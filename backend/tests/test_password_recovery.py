"""Recovery exercises real transactions and models; only email delivery is captured."""
from datetime import datetime, timedelta, timezone
import hashlib
from uuid import uuid4
import re

import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.main import app
from app.users.models import User


@pytest.fixture
def recovery(client, monkeypatch):
    from app.auth import recovery_mail
    settings = get_settings()
    monkeypatch.setattr(settings, 'smtp_host', 'smtp.example.test')
    monkeypatch.setattr(settings, 'smtp_from', 'noreply@example.test')
    messages = []
    monkeypatch.setattr(recovery_mail, 'send_reset_email', lambda email, url, language: messages.append((email, url, language)))
    app.state.request_limiter.clear()
    email = f'recovery-{uuid4().hex}@example.com'
    assert client.post('/auth/signup', json={
        'email': email, 'password': 'original-password', 'username': 'recovery_' + uuid4().hex[:21],
    }).status_code == 201
    yield email, messages
    app.state.request_limiter.clear()


def request_code(client, recovery):
    email, messages = recovery
    res = client.post('/auth/forgot-password', json={'email': email})
    assert res.status_code == 202, res.text
    assert len(messages) == 1
    return messages[-1][1]


def verify(client, email, code):
    return client.post('/auth/verify-reset-code', json={'email': email, 'code': code})


def grant(client, recovery, code=None):
    response = verify(client, recovery[0], code or request_code(client, recovery))
    assert response.status_code == 200, response.text
    assert response.headers['Cache-Control'] == 'no-store'
    value = response.json()['reset_token']
    assert re.fullmatch(r'[A-Za-z0-9_-]{43}', value)
    return value


def redeem(client, email, token):
    return client.post('/auth/reset-password', json={'email': email, 'reset_token': token, 'new_password': 'replacement-password'})


def test_recovery_is_private_and_stores_only_digest(client, db, recovery):
    code = request_code(client, recovery)
    known = client.post('/auth/forgot-password', json={'email': recovery[0]})
    unknown = client.post('/auth/forgot-password', json={'email': 'absent@example.com'})
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    assert len(recovery[1]) == 1
    user = db.scalar(select(User).where(User.email == recovery[0]))
    assert re.fullmatch(r'[0-9]{6}', code)
    assert user.password_reset_digest not in (code, hashlib.sha256(code.encode()).hexdigest())
    assert code not in known.text
    assert datetime.now(timezone.utc) < user.password_reset_expires_at < datetime.now(timezone.utc) + timedelta(minutes=11)


def test_verification_consumes_code_without_changing_password_or_logging_in(client, db, recovery):
    code = request_code(client, recovery)
    token = grant(client, recovery, code)
    user = db.scalar(select(User).where(User.email == recovery[0]))
    assert user.password_reset_digest not in (token, hashlib.sha256(token.encode()).hexdigest())
    assert datetime.now(timezone.utc) < user.password_reset_expires_at < datetime.now(timezone.utc) + timedelta(minutes=6)
    assert verify(client, recovery[0], code).status_code == 400
    assert client.post('/auth/login', json={'email': recovery[0], 'password': 'original-password'}).status_code == 200
    assert client.get('/users/me', headers={'Authorization': f'Bearer {token}'}).status_code == 401


def test_grant_reset_revokes_sessions_and_is_single_use(client, db, recovery):
    old = client.post('/auth/login', json={'email': recovery[0], 'password': 'original-password'}).json()['access_token']
    token = grant(client, recovery)
    assert redeem(client, recovery[0], token).status_code == 204
    assert client.get('/users/me', headers={'Authorization': f'Bearer {old}'}).status_code == 401
    assert client.post('/auth/login', json={'email': recovery[0], 'password': 'original-password'}).status_code == 401
    assert client.post('/auth/login', json={'email': recovery[0], 'password': 'replacement-password'}).status_code == 200
    assert redeem(client, recovery[0], token).status_code == 400
    assert db.scalar(select(User).where(User.email == recovery[0])).password_reset_digest is None


@pytest.mark.parametrize('stage', ['code', 'grant'])
def test_expired_or_deleted_capability_cannot_be_used(client, db, recovery, stage):
    value = request_code(client, recovery) if stage == 'code' else grant(client, recovery)
    user = db.scalar(select(User).where(User.email == recovery[0]))
    user.password_reset_expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    db.commit()
    call = verify if stage == 'code' else redeem
    assert call(client, recovery[0], value).status_code == 400
    user.password_reset_expires_at = datetime.now(timezone.utc) + timedelta(minutes=5)
    user.deleted_at = datetime.now(timezone.utc)
    db.commit()
    assert call(client, recovery[0], value).status_code == 400


@pytest.mark.parametrize('stage', ['code', 'grant'])
def test_password_change_revokes_recovery_at_both_stages(client, recovery, stage):
    value = request_code(client, recovery) if stage == 'code' else grant(client, recovery)
    login = client.post('/auth/login', json={'email': recovery[0], 'password': 'original-password'}).json()
    assert client.post('/auth/change-password', headers={'Authorization': f"Bearer {login['access_token']}"},
                       json={'current_password': 'original-password', 'new_password': 'changed-password'}).status_code == 204
    call = verify if stage == 'code' else redeem
    assert call(client, recovery[0], value).status_code == 400


def test_validation_redacts_code_token_password_and_rejects_old_combined_request(client, recovery):
    for path, payload in [('/auth/verify-reset-code', {'email': recovery[0], 'code': 'sensitive-code'}),
                          ('/auth/reset-password', {'email': recovery[0], 'reset_token': 'sensitive-token', 'new_password': 'secret'}),
                          ('/auth/reset-password', {'email': recovery[0], 'code': '012345', 'new_password': 'secret'})]:
        response = client.post(path, json=payload)
        assert response.status_code == 422
        for private in ['sensitive-code', 'sensitive-token', 'secret', '012345']:
            assert private not in response.text


def test_unconfigured_recovery_is_uniform(client, monkeypatch):
    monkeypatch.setattr(get_settings(), 'smtp_host', None)
    app.state.request_limiter.clear()
    for email in ['unknown@example.com', 'test@test.com']:
        res = client.post('/auth/forgot-password', json={'email': email})
        assert res.status_code == 503
        assert res.json()['code'] == 'PASSWORD_RECOVERY_UNAVAILABLE'


def test_smtp_failure_does_not_expose_account_or_secret(client, recovery, monkeypatch, caplog):
    def fail(*args): raise OSError('secret SMTP information')
    monkeypatch.setattr('app.auth.recovery_mail.send_reset_email', fail)
    assert client.post('/auth/forgot-password', json={'email': recovery[0]}).status_code == 202
    assert 'secret SMTP information' not in caplog.text
    assert recovery[0] not in caplog.text


def test_recovery_ip_rate_limit(client, recovery):
    for i in range(10):
        assert client.post('/auth/forgot-password', json={'email': f'unknown{i}@example.com'}).status_code == 202
    response = client.post('/auth/forgot-password', json={'email': 'another@example.com'})
    assert response.status_code == 429
    assert int(response.headers['Retry-After']) > 0


@pytest.mark.parametrize('stage', ['code', 'grant'])
def test_resend_revokes_previous_stage(client, db, recovery, stage):
    previous = request_code(client, recovery) if stage == 'code' else grant(client, recovery)
    user = db.scalar(select(User).where(User.email == recovery[0]))
    user.password_reset_sent_at -= timedelta(seconds=61)
    db.commit()
    app.state.request_limiter.clear()
    assert client.post('/auth/forgot-password', json={'email': recovery[0]}).status_code == 202
    current = recovery[1][-1][1]
    call = verify if stage == 'code' else redeem
    assert call(client, recovery[0], previous).status_code == 400
    assert redeem(client, recovery[0], grant(client, recovery, current)).status_code == 204


@pytest.mark.parametrize('stage', ['code', 'grant'])
def test_concurrent_consumption_only_one_succeeds(client, recovery, stage):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from conftest import TestingSessionLocal
    from app.auth.recovery import verify_reset_code, reset_password
    from app.core.unit_of_work import build_unit_of_work
    value = request_code(client, recovery) if stage == 'code' else grant(client, recovery)
    barrier = Barrier(2)
    def consume(_):
        with TestingSessionLocal() as session:
            barrier.wait(timeout=10)
            with build_unit_of_work(session).begin():
                result = (verify_reset_code(session, recovery[0], value) if stage == 'code'
                          else reset_password(session, recovery[0], value, 'replacement-password'))
            return bool(result)
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(consume, range(2))) == [False, True]


def test_commit_failure_rolls_back_each_stage(client, db, recovery, monkeypatch):
    def fail(): raise RuntimeError('simulated commit failure')
    with monkeypatch.context() as patch:
        patch.setattr(db, 'commit', fail)
        with pytest.raises(RuntimeError, match='simulated commit failure'):
            client.post('/auth/forgot-password', json={'email': recovery[0]})
    assert recovery[1] == []
    app.state.request_limiter.clear()
    code = request_code(client, recovery)
    with monkeypatch.context() as patch:
        patch.setattr(db, 'commit', fail)
        with pytest.raises(RuntimeError, match='simulated commit failure'):
            verify(client, recovery[0], code)
    token = grant(client, recovery, code)
    with monkeypatch.context() as patch:
        patch.setattr(db, 'commit', fail)
        with pytest.raises(RuntimeError, match='simulated commit failure'):
            redeem(client, recovery[0], token)
    assert client.post('/auth/login', json={'email': recovery[0], 'password': 'original-password'}).status_code == 200
    assert redeem(client, recovery[0], token).status_code == 204


def test_wrong_guesses_commit_and_exhaust_five_attempts(client, db, recovery):
    code = request_code(client, recovery)
    wrong = '111111' if code != '111111' else '222222'
    for expected in range(1, 6):
        assert verify(client, recovery[0], wrong).status_code == 400
        db.expire_all()
        assert db.scalar(select(User).where(User.email == recovery[0])).password_reset_attempts == expected
    assert verify(client, recovery[0], code).status_code == 400


def test_code_and_grant_are_bound_to_account(client, recovery):
    code = request_code(client, recovery)
    response = verify(client, 'absent@example.com', code)
    assert response.status_code == 400 and response.json()['code'] == 'PASSWORD_RESET_INVALID'
    token = grant(client, recovery, code)
    assert redeem(client, 'absent@example.com', token).status_code == 400
    assert redeem(client, recovery[0], 'a' * 43).status_code == 400
    assert redeem(client, recovery[0], token).status_code == 204


def test_leading_zero_code_is_valid(client, recovery, monkeypatch):
    monkeypatch.setattr('app.auth.recovery.secrets.randbelow', lambda _: 123)
    assert request_code(client, recovery) == '000123'
    assert redeem(client, recovery[0], grant(client, recovery, '000123')).status_code == 204


def test_concurrent_wrong_guesses_preserve_budget(client, db, recovery):
    from concurrent.futures import ThreadPoolExecutor
    from conftest import TestingSessionLocal
    from app.auth.recovery import verify_reset_code
    from app.core.unit_of_work import build_unit_of_work
    code = request_code(client, recovery)
    wrong = '111111' if code != '111111' else '222222'
    def guess(_):
        with TestingSessionLocal() as session:
            with build_unit_of_work(session).begin():
                return verify_reset_code(session, recovery[0], wrong)
    with ThreadPoolExecutor(max_workers=8) as pool:
        assert not any(pool.map(guess, range(8)))
    db.expire_all()
    assert db.scalar(select(User).where(User.email == recovery[0])).password_reset_attempts == 5
    assert verify(client, recovery[0], code).status_code == 400


@pytest.mark.parametrize('ordinary_change', [False, True])
def test_password_write_preserves_send_cooldown(client, recovery, ordinary_change):
    code = request_code(client, recovery)
    if ordinary_change:
        login = client.post('/auth/login', json={'email': recovery[0], 'password': 'original-password'}).json()
        result = client.post('/auth/change-password', headers={'Authorization': f"Bearer {login['access_token']}"},
                             json={'current_password': 'original-password', 'new_password': 'replacement-password'})
    else:
        result = redeem(client, recovery[0], grant(client, recovery, code))
    assert result.status_code == 204
    app.state.request_limiter.clear()
    assert client.post('/auth/forgot-password', json={'email': recovery[0]}).status_code == 202
    assert len(recovery[1]) == 1


def test_recovery_configuration_requires_secure_production_smtp():
    from pydantic import ValidationError
    from app.core.config import Settings
    with pytest.raises(ValidationError):
        Settings(database_url='postgresql://test:test@localhost/test', jwt_secret='x' * 40,
                 app_env='production', frontend_url='https://example.com', smtp_host='mail.example.com',
                 smtp_security='plain', _env_file=None)


def test_optional_delivery_accepts_empty_compose_environment():
    from app.core.config import Settings
    Settings(database_url='postgresql://test:test@localhost/test', jwt_secret='x' * 40,
             app_env='production', frontend_url='https://example.com',
             smtp_host='', smtp_from='', smtp_username='', smtp_password='', _env_file=None)


@pytest.mark.parametrize('security,language', [('starttls', 'en'), ('ssl', 'zh-CN')])
def test_smtp_transport_encrypts_before_auth_and_formats_email(monkeypatch, security, language):
    from app.auth import recovery_mail
    from pydantic import SecretStr
    settings = get_settings()
    for key, value in dict(smtp_host='smtp.example.test', smtp_port=587, smtp_security=security,
                           smtp_from='noreply@example.test', smtp_username='sender', smtp_password=SecretStr('private')).items():
        monkeypatch.setattr(settings, key, value)
    calls, messages = [], []
    class Transport:
        def __init__(self, host, port, **kwargs):
            calls.append('connect')
            assert kwargs['timeout'] == 10
            if security == 'ssl':
                assert kwargs['context'].check_hostname
        def __enter__(self): return self
        def __exit__(self, *args): pass
        def starttls(self, context):
            assert context.check_hostname
            calls.append('tls')
        def login(self, username, password):
            assert (username, password) == ('sender', 'private')
            calls.append('login')
        def send_message(self, message):
            calls.append('send')
            messages.append(message)
    monkeypatch.setattr(recovery_mail.smtplib, 'SMTP_SSL' if security == 'ssl' else 'SMTP', Transport)
    code = '012345'
    recovery_mail.send_reset_email('person@example.com', code, language)
    assert calls == (['connect', 'tls', 'login', 'send'] if security == 'starttls' else ['connect', 'login', 'send'])
    assert messages[0]['To'] == 'person@example.com'
    assert messages[0]['From'] == 'noreply@example.test'
    assert code in messages[0].get_content()
    assert 'http' not in messages[0].get_content()
    assert 'private' not in messages[0].as_string()
