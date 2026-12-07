"""Real DB/API tests; replace only Google's external identity boundary."""
from datetime import datetime, timezone
from uuid import uuid4

import pytest
from sqlalchemy import select, func

from app.core.config import get_settings
from app.main import app
from app.users.models import User


@pytest.fixture
def google(client):
    from app.auth.google_dependencies import get_google_verifier
    from app.auth.google_provider import GoogleAccount
    class Verifier:
        account = GoogleAccount(subject=uuid4().hex, email=f'google-{uuid4().hex}@example.com')
        def verify(self, token):
            assert token == 'google-test-token'
            return self.account
    verifier = Verifier()
    app.dependency_overrides[get_google_verifier] = lambda: verifier
    app.state.request_limiter.clear()
    yield verifier
    app.state.request_limiter.clear()


def sign_in(client):
    return client.post('/auth/google', json={'id_token': 'google-test-token'})


def password_account(client, email):
    assert client.post('/auth/signup', json={
        'email': email, 'password': 'original-password', 'username': 'google_pw_' + uuid4().hex[:20],
    }).status_code == 201
    result = client.post('/auth/login', json={'email': email, 'password': 'original-password'})
    return {'Authorization': 'Bearer ' + result.json()['access_token']}


def link(client, headers):
    return client.post('/auth/google/link', headers=headers,
                       json={'id_token': 'google-test-token'})


def test_unconfigured_google_is_unavailable_not_a_fake_login(client, monkeypatch):
    monkeypatch.setattr(get_settings(), 'google_web_client_id', None)
    response = sign_in(client)
    assert response.status_code == 503
    assert response.json()['code'] == 'GOOGLE_AUTH_NOT_CONFIGURED'


def test_google_photo_persists_refreshes_and_unlink_clears_it(client, google):
    from app.auth.google_provider import GoogleAccount
    photo = 'https://lh3.googleusercontent.com/a/original'
    google.account = GoogleAccount(google.account.subject, google.account.email, photo)
    headers = password_account(client, google.account.email)
    assert link(client, headers).status_code == 204
    assert client.get('/auth/methods', headers=headers).json()['google_avatar_url'] == photo
    replacement = 'https://lh3.googleusercontent.com/a/updated'
    google.account = GoogleAccount(google.account.subject, google.account.email, replacement)
    assert sign_in(client).status_code == 200
    assert client.get('/auth/methods', headers=headers).json()['google_avatar_url'] == replacement
    other = password_account(client, f'photo-other-{uuid4().hex}@example.com')
    assert client.get('/auth/methods', headers=other).json()['google_avatar_url'] is None
    assert client.delete('/auth/google/link', headers=headers).status_code == 204
    assert client.get('/auth/methods', headers=headers).json()['google_avatar_url'] is None


def test_new_google_account_is_passwordless_and_repeat_uses_same_user(client, db, google):
    from app.auth.google_models import GoogleIdentity
    first = sign_in(client)
    assert first.status_code == 200, first.text
    headers = {'Authorization': 'Bearer ' + first.json()['access_token']}
    me = client.get('/users/me', headers=headers).json()
    user = db.get(User, me['id'])
    assert user.password_hash is None
    assert me['current_value'] == 0
    assert 'password_hash' not in me and 'subject' not in me
    assert client.get('/auth/methods', headers=headers).json() == {'password_enabled': False, 'google_linked': True, 'google_avatar_url': None}
    assert db.scalar(select(func.count()).select_from(GoogleIdentity).where(GoogleIdentity.subject == google.account.subject)) == 1
    again = sign_in(client)
    assert client.get('/users/me', headers={'Authorization': 'Bearer ' + again.json()['access_token']}).json()['id'] == me['id']
    assert client.post('/auth/login', json={'email': me['email'], 'password': 'anything'}).status_code == 401
    response = client.post('/auth/change-password', headers=headers,
                           json={'current_password': 'anything', 'new_password': 'replacement-password'})
    assert response.status_code == 409 and response.json()['code'] == 'PASSWORD_NOT_SET'


def test_same_email_requires_explicit_link_and_preserves_all_account_fields(client, db, google):
    from app.auth.google_models import GoogleIdentity
    headers = password_account(client, google.account.email)
    me = client.get('/users/me', headers=headers).json()
    user = db.get(User, me['id'])
    user.current_value, user.display_name = 37, 'Keep my name'
    db.commit()
    before = (user.id, user.password_hash, user.current_value, user.display_name, user.auth_version)
    response = sign_in(client)
    assert response.status_code == 409 and response.json()['code'] == 'GOOGLE_LINK_REQUIRED'
    assert db.get(GoogleIdentity, user.id) is None
    assert link(client, headers).status_code == 204
    assert link(client, headers).status_code == 204
    db.refresh(user)
    assert (user.id, user.password_hash, user.current_value, user.display_name, user.auth_version) == before
    assert client.get('/auth/methods', headers=headers).json() == {'password_enabled': True, 'google_linked': True, 'google_avatar_url': None}
    signed = sign_in(client)
    assert client.get('/users/me', headers={'Authorization': 'Bearer ' + signed.json()['access_token']}).json()['id'] == me['id']


def test_email_case_variants_are_reserved_without_merging(client, db, google):
    headers = password_account(client, google.account.email.upper())
    before = client.get('/users/me', headers=headers).json()['id']
    assert sign_in(client).status_code == 409
    assert link(client, headers).status_code == 204
    result = sign_in(client)
    assert client.get('/users/me', headers={'Authorization': 'Bearer ' + result.json()['access_token']}).json()['id'] == before


def test_link_requires_session_and_matching_verified_google_email(client, db, google):
    from app.auth.google_models import GoogleIdentity
    assert link(client, {}).status_code in (401, 403)
    headers = password_account(client, f'other-{uuid4().hex}@example.com')
    response = link(client, headers)
    assert response.status_code == 403 and response.json()['code'] == 'GOOGLE_EMAIL_MISMATCH'
    me = client.get('/users/me', headers=headers).json()
    assert db.get(GoogleIdentity, me['id']) is None


def test_google_subject_is_stable_and_does_not_overwrite_local_profile(client, db, google):
    from app.auth.google_provider import GoogleAccount
    signed = sign_in(client)
    headers = {'Authorization': 'Bearer ' + signed.json()['access_token']}
    me = client.get('/users/me', headers=headers).json()
    google.account = GoogleAccount(subject=google.account.subject, email=f'changed-{uuid4().hex}@example.com')
    signed = sign_in(client)
    now = client.get('/users/me', headers={'Authorization': 'Bearer ' + signed.json()['access_token']}).json()
    assert (now['id'], now['email']) == (me['id'], me['email'])


def test_subject_cannot_move_between_users_and_binding_cannot_be_replaced(client, db, google):
    from app.auth.google_provider import GoogleAccount
    headers = password_account(client, google.account.email)
    assert link(client, headers).status_code == 204
    original = google.account
    google.account = GoogleAccount(subject=uuid4().hex, email=original.email)
    assert link(client, headers).status_code == 409
    other = password_account(client, f'other-{uuid4().hex}@example.com')
    other_email = client.get('/users/me', headers=other).json()['email']
    google.account = GoogleAccount(subject=original.subject, email=other_email)
    assert link(client, other).status_code == 409


@pytest.mark.parametrize('linked', [False, True])
def test_deleted_accounts_are_not_recreated(client, db, google, linked):
    if linked:
        token = sign_in(client).json()['access_token']
        headers = {'Authorization': 'Bearer ' + token}
    else:
        headers = password_account(client, google.account.email)
    user = db.get(User, client.get('/users/me', headers=headers).json()['id'])
    user.deleted_at = datetime.now(timezone.utc)
    db.commit()
    assert sign_in(client).status_code in (401, 409)
    assert db.scalar(select(func.count()).select_from(User).where(User.email == google.account.email)) == 1


def test_google_only_account_requires_username_setup_instead_of_recovery(client, db, google, monkeypatch):
    from app.auth import recovery_mail
    settings = get_settings()
    monkeypatch.setattr(settings, 'smtp_host', 'smtp.example.test')
    monkeypatch.setattr(settings, 'smtp_from', 'sender@example.test')
    codes = []
    monkeypatch.setattr(recovery_mail, 'send_reset_email', lambda email, code, language: codes.append(code))
    old = sign_in(client).json()['access_token']
    headers = {'Authorization': 'Bearer ' + old}
    before = client.get('/users/me', headers=headers).json()
    user = db.get(User, before['id'])
    stored_before = {column.name: getattr(user, column.name) for column in User.__table__.columns}
    assert stored_before['password_hash'] is None and stored_before['username'] is None

    assert client.post('/auth/forgot-password', json={'email': google.account.email}).status_code == 202
    assert codes == []
    assert client.post('/auth/verify-reset-code', json={
        'email': google.account.email, 'code': '000123',
    }).status_code == 400
    assert client.post('/auth/reset-password', json={
        'email': google.account.email, 'reset_token': 'a' * 43, 'new_password': 'replacement-password',
    }).status_code == 400
    db.expire_all()
    user = db.get(User, before['id'])
    assert {column.name: getattr(user, column.name) for column in User.__table__.columns} == stored_before
    assert client.get('/users/me', headers=headers).json() == before
    assert client.get('/auth/methods', headers=headers).json() == {
        'password_enabled': False, 'google_linked': True, 'google_avatar_url': None,
    }

    username = 'setup_' + uuid4().hex[:20]
    assert client.post('/auth/set-password', headers=headers, json={
        'username': username, 'new_password': 'replacement-password',
    }).status_code == 204
    assert client.get('/users/me', headers=headers).status_code == 401
    for identifier in (username, google.account.email):
        signed = client.post('/auth/login', json={
            'email': identifier, 'password': 'replacement-password',
        })
        assert signed.status_code == 200, signed.text
        current = {'Authorization': 'Bearer ' + signed.json()['access_token']}
        after = client.get('/users/me', headers=current).json()
        assert after['id'] == before['id'] and after['username'] == username
    assert client.get('/auth/methods', headers=current).json() == {
        'password_enabled': True, 'google_linked': True, 'google_avatar_url': None,
    }


def test_commit_failure_leaves_no_partial_google_account(client, db, google, monkeypatch):
    from app.auth.google_models import GoogleIdentity
    def fail(): raise RuntimeError('simulated commit failure')
    with monkeypatch.context() as patch:
        patch.setattr(db, 'commit', fail)
        with pytest.raises(RuntimeError, match='simulated commit failure'):
            sign_in(client)
    assert db.scalar(select(User).where(User.email == google.account.email)) is None
    assert db.scalar(select(GoogleIdentity).where(GoogleIdentity.subject == google.account.subject)) is None
    assert sign_in(client).status_code == 200


def test_google_payload_validation_does_not_echo_tokens_or_passwords(client):
    for path, payload in [('/auth/google', {'id_token': 'sensitive-google-token', 'user_id': 'spoofed'}),
                          ('/auth/google/link', {'id_token': 'sensitive-google-token', 'current_password': 'sensitive-password', 'user_id': 'spoofed'})]:
        # Link auth is checked first; use a real session for schema validation.
        headers = password_account(client, f'validation-{uuid4().hex}@example.com') if path.endswith('/link') else {}
        response = client.post(path, json=payload, headers=headers)
        assert response.status_code == 422
        assert 'sensitive-google-token' not in response.text and 'sensitive-password' not in response.text


def test_concurrent_google_signups_create_one_identity(client, db, google):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from conftest import TestingSessionLocal
    from app.auth.google_dependencies import build_google_service
    from app.auth.google_models import GoogleIdentity
    from app.core.unit_of_work import build_unit_of_work
    barrier = Barrier(2)
    def create(_):
        with TestingSessionLocal() as session:
            barrier.wait(timeout=10)
            with build_unit_of_work(session).begin():
                user = build_google_service(session, google).sign_in('google-test-token')
                return user.id
    with ThreadPoolExecutor(max_workers=2) as pool:
        ids = list(pool.map(create, range(2)))
    assert ids[0] == ids[1]
    assert db.scalar(select(func.count()).select_from(GoogleIdentity).where(GoogleIdentity.subject == google.account.subject)) == 1


def test_link_commit_failure_preserves_password_account(client, db, google, monkeypatch):
    from app.auth.google_models import GoogleIdentity
    headers = password_account(client, google.account.email)
    user_id = client.get('/users/me', headers=headers).json()['id']
    def fail(): raise RuntimeError('simulated commit failure')
    with monkeypatch.context() as patch:
        patch.setattr(db, 'commit', fail)
        with pytest.raises(RuntimeError, match='simulated commit failure'):
            link(client, headers)
    assert db.get(GoogleIdentity, user_id) is None
    assert client.get('/users/me', headers=headers).status_code == 200
    assert sign_in(client).status_code == 409


def test_link_rechecks_session_version_after_account_lock(client, db, google):
    from app.auth.google_dependencies import build_google_service
    from app.auth.google_models import GoogleIdentity
    from app.errors.exception import AuthenticationError
    headers = password_account(client, google.account.email)
    user = db.get(User, client.get('/users/me', headers=headers).json()['id'])
    old_version = user.auth_version
    user.auth_version += 1
    db.commit()
    with pytest.raises(AuthenticationError):
        build_google_service(db, google).link(user.id, old_version, 'google-test-token')
    db.rollback()
    assert db.get(GoogleIdentity, user.id) is None


def test_ordinary_signup_winning_insert_race_requires_link(client, db, google, monkeypatch):
    from conftest import TestingSessionLocal
    from app.auth.google_models import GoogleIdentity
    from app.auth.google_repository import GoogleIdentityRepository
    from app.auth.security import hash_password
    original = GoogleIdentityRepository.create_account
    def competing_signup(repo, subject, email):
        with TestingSessionLocal.begin() as other:
            other.add(User(email=email, username='competing_' + uuid4().hex[:20],
                           password_hash=hash_password('original-password')))
        return original(repo, subject, email)
    monkeypatch.setattr(GoogleIdentityRepository, 'create_account', competing_signup)
    response = sign_in(client)
    assert response.status_code == 409 and response.json()['code'] == 'GOOGLE_LINK_REQUIRED'
    assert db.scalar(select(func.count()).select_from(User).where(User.email == google.account.email)) == 1
    assert db.scalar(select(GoogleIdentity).where(GoogleIdentity.subject == google.account.subject)) is None
    assert client.post('/auth/login', json={'email': google.account.email, 'password': 'original-password'}).status_code == 200


def test_two_subjects_with_same_email_never_create_two_accounts(client, db, google):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from conftest import TestingSessionLocal
    from app.auth.google_dependencies import build_google_service
    from app.auth.google_provider import GoogleAccount
    from app.auth.errors import GoogleLinkRequiredError
    from app.core.unit_of_work import build_unit_of_work
    verifiers = [type(google)(), type(google)()]
    for verifier in verifiers:
        verifier.account = GoogleAccount(subject=uuid4().hex, email=google.account.email)
    barrier = Barrier(2)
    def create(verifier):
        with TestingSessionLocal() as session:
            barrier.wait(timeout=10)
            try:
                with build_unit_of_work(session).begin():
                    build_google_service(session, verifier).sign_in('google-test-token')
                return 'created'
            except GoogleLinkRequiredError:
                return 'link-required'
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(create, verifiers)) == ['created', 'link-required']
    assert db.scalar(select(func.count()).select_from(User).where(User.email == google.account.email)) == 1


def test_ordinary_signup_cannot_bypass_google_email_reservation(client, google):
    assert sign_in(client).status_code == 200
    response = client.post('/auth/signup', json={
        'email': google.account.email.upper(), 'password': 'original-password',
        'username': 'reserved_' + uuid4().hex[:21],
    })
    assert response.status_code == 409


def test_legacy_apk_password_field_remains_accepted(client, google):
    password = 'p' * 200
    assert client.post('/auth/signup', json={
        'email': google.account.email, 'password': password, 'username': 'legacy_' + uuid4().hex[:23],
    }).status_code == 201
    result = client.post('/auth/login', json={'email': google.account.email, 'password': password})
    headers = {'Authorization': 'Bearer ' + result.json()['access_token']}
    assert client.post('/auth/google/link', headers=headers,
                       json={'id_token': 'google-test-token', 'current_password': password}).status_code == 204


def test_case_variant_signup_race_creates_only_one_account(client, db, google):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from conftest import TestingSessionLocal
    from app.auth.google_dependencies import build_google_service
    from app.auth.dependencies import build_auth_service
    from app.users.dependencies import build_user_service
    from app.core.unit_of_work import build_unit_of_work
    from app.errors.exception import ConflictError
    from app.auth.errors import GoogleLinkRequiredError
    barrier = Barrier(2)
    def create(use_google):
        with TestingSessionLocal() as session:
            barrier.wait(timeout=10)
            try:
                with build_unit_of_work(session).begin():
                    if use_google:
                        build_google_service(session, google).sign_in('google-test-token')
                    else:
                        build_auth_service(build_user_service(session)).signup_user(
                            google.account.email.upper(), 'original-password',
                            username='race_' + uuid4().hex[:25],
                        )
                return 'created'
            except (ConflictError, GoogleLinkRequiredError):
                return 'reserved'
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(create, [True, False])) == ['created', 'reserved']
    assert db.scalar(select(func.count()).select_from(User).where(func.lower(User.email) == google.account.email.lower())) == 1


def test_unlink_preserves_password_data_and_is_idempotent(client, db, google):
    from app.auth.google_models import GoogleIdentity
    headers = password_account(client, google.account.email)
    assert link(client, headers).status_code == 204
    before = client.get('/users/me', headers=headers).json()
    assert client.delete('/auth/google/link', headers=headers).status_code == 204
    assert client.delete('/auth/google/link', headers=headers).status_code == 204
    assert client.get('/auth/methods', headers=headers).json() == {'password_enabled': True, 'google_linked': False, 'google_avatar_url': None}
    assert client.get('/users/me', headers=headers).json() == before
    assert db.get(GoogleIdentity, before['id']) is None
    assert sign_in(client).status_code == 409
    assert client.post('/auth/login', json={'email': google.account.email, 'password': 'original-password'}).status_code == 200


def test_unlink_cannot_remove_last_login_method_or_target_other_user(client, google):
    token = sign_in(client).json()['access_token']
    headers = {'Authorization': 'Bearer ' + token}
    assert client.delete('/auth/google/link').status_code == 401
    result = client.delete('/auth/google/link', headers=headers)
    assert result.status_code == 409 and result.json()['code'] == 'PASSWORD_NOT_SET'
    other = password_account(client, f'other-{uuid4().hex}@example.com')
    assert client.delete('/auth/google/link', headers=other).status_code == 204
    assert client.get('/auth/methods', headers=headers).json()['google_linked'] is True


def test_unlink_commit_failure_rolls_back_binding(client, db, google, monkeypatch):
    headers = password_account(client, google.account.email)
    assert link(client, headers).status_code == 204
    def fail(): raise RuntimeError('simulated unlink commit failure')
    with monkeypatch.context() as patch:
        patch.setattr(db, 'commit', fail)
        with pytest.raises(RuntimeError, match='simulated unlink commit failure'):
            client.delete('/auth/google/link', headers=headers)
    assert client.get('/auth/methods', headers=headers).json()['google_linked'] is True


def test_unlink_rechecks_auth_version_and_stale_identity_cannot_sign_in(client, db, google):
    from app.auth.google_dependencies import build_google_service
    from app.auth.google_models import GoogleIdentity
    from app.auth.errors import GoogleInvalidTokenError
    from app.errors.exception import AuthenticationError
    headers = password_account(client, google.account.email)
    assert link(client, headers).status_code == 204
    user = db.get(User, client.get('/users/me', headers=headers).json()['id'])
    service = build_google_service(db, google)
    with pytest.raises(AuthenticationError):
        service.unlink(user.id, user.auth_version - 1)
    identity = db.get(GoogleIdentity, user.id)
    assert client.delete('/auth/google/link', headers=headers).status_code == 204
    with pytest.raises(GoogleInvalidTokenError):
        service._linked_user(identity)
