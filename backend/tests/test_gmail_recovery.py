"""Exercise Gmail HTTPS delivery without sending real emails."""
import base64
from email import policy
from email.parser import BytesParser

import pytest
from pydantic import SecretStr, ValidationError

from app.core.config import Settings, get_settings
from test_password_recovery import recovery
from app.auth import recovery_mail
from app.auth.recovery import require_recovery_config


def configure(monkeypatch):
    settings = get_settings()
    values = dict(recovery_mail_provider='gmail_api', gmail_from='sender@gmail.com',
                  gmail_client_id='mail-client', gmail_client_secret=SecretStr('client-private'),
                  gmail_refresh_token=SecretStr('refresh-private'), smtp_host=None)
    for key, value in values.items():
        monkeypatch.setattr(settings, key, value)


@pytest.mark.parametrize('language', ['en', 'zh-CN'])
def test_gmail_refreshes_and_sends_mime_over_https(monkeypatch, language):
    configure(monkeypatch)
    calls = []
    class Response:
        status_code = 200
        def __init__(self, payload): self.payload = payload
        def raise_for_status(self): pass
        def json(self): return self.payload
    def post(url, **kwargs):
        calls.append((url, kwargs))
        assert kwargs['timeout'] == 10
        assert kwargs['allow_redirects'] is False
        if len(calls) == 1:
            assert url == 'https://oauth2.googleapis.com/token'
            assert kwargs['data'] == dict(client_id='mail-client', client_secret='client-private',
                refresh_token='refresh-private', grant_type='refresh_token')
            return Response({'access_token': 'access-private'})
        assert url == 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send'
        assert kwargs['headers']['Authorization'] == 'Bearer access-private'
        message = BytesParser(policy=policy.default).parsebytes(base64.urlsafe_b64decode(kwargs['json']['raw']))
        assert message['From'] == 'sender@gmail.com'
        assert message['To'] == 'recipient@example.com'
        assert '012345' in message.get_content()
        assert ('验证码' in message.get_content()) == (language == 'zh-CN')
        assert 'private' not in message.as_string()
        return Response({'id': 'sent'})
    monkeypatch.setattr(recovery_mail.requests, 'post', post)
    require_recovery_config()
    recovery_mail.send_reset_email('recipient@example.com', '012345', language)
    assert len(calls) == 2


@pytest.mark.parametrize('failure_at', [1, 2])
def test_gmail_failure_is_redacted_and_never_falls_back_to_smtp(monkeypatch, caplog, failure_at):
    configure(monkeypatch)
    calls = []
    class Response:
        status_code = 200
        def raise_for_status(self): pass
        def json(self): return {'access_token': 'access-private'}
    def post(*args, **kwargs):
        calls.append(args)
        if len(calls) == failure_at:
            raise RuntimeError('refresh-private recipient@example.com 012345')
        return Response()
    monkeypatch.setattr(recovery_mail.requests, 'post', post)
    monkeypatch.setattr(recovery_mail.smtplib, 'SMTP', lambda *a, **k: pytest.fail('SMTP fallback'))
    recovery_mail.deliver_reset_email('recipient@example.com', '012345', 'en')
    assert len(calls) == failure_at
    assert 'Password recovery email delivery failed' in caplog.text
    for secret in ('refresh-private', 'recipient@example.com', '012345'):
        assert secret not in caplog.text


@pytest.mark.parametrize('missing', ['gmail_from', 'gmail_client_id', 'gmail_client_secret', 'gmail_refresh_token'])
def test_selected_gmail_provider_rejects_incomplete_credentials(missing):
    values = dict(database_url='postgresql://test:test@localhost/test', jwt_secret='x'*40,
                  recovery_mail_provider='gmail_api', gmail_from='sender@gmail.com',
                  gmail_client_id='mail-client', gmail_client_secret='private', gmail_refresh_token='private')
    values[missing] = ''
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **values)


def test_disabled_gmail_credentials_accept_empty_compose_values():
    Settings(_env_file=None, database_url='postgresql://test:test@localhost/test', jwt_secret='x'*40,
             recovery_mail_provider='smtp', gmail_from='', gmail_client_id='',
             gmail_client_secret='', gmail_refresh_token='')


@pytest.mark.parametrize('status', [302, 400, 401, 403, 429, 500])
@pytest.mark.parametrize('failure_at', [1, 2])
def test_http_rejections_do_not_continue_or_leak_provider_response(monkeypatch, caplog, status, failure_at):
    configure(monkeypatch)
    calls = []
    class Response:
        def __init__(self, status_code): self.status_code = status_code
        def raise_for_status(self):
            if self.status_code >= 400:
                raise recovery_mail.requests.HTTPError('provider-secret-body')
        def json(self): return {'access_token': 'access-private'}
    def post(*args, **kwargs):
        calls.append(args)
        assert kwargs['allow_redirects'] is False
        return Response(status if len(calls) == failure_at else 200)
    monkeypatch.setattr(recovery_mail.requests, 'post', post)
    recovery_mail.deliver_reset_email('recipient@example.com', '012345', 'en')
    assert len(calls) == failure_at
    assert 'Password recovery email delivery failed' in caplog.text
    assert 'provider-secret-body' not in caplog.text


@pytest.mark.parametrize('payload', [{}, {'access_token': ''}, {'access_token': 123}, {'access_token': 'bad\r\nheader'}])
def test_invalid_token_response_never_sends_email(monkeypatch, caplog, payload):
    configure(monkeypatch)
    calls = []
    class Response:
        status_code = 200
        def raise_for_status(self): pass
        def json(self): return payload
    def post(*args, **kwargs):
        calls.append(args)
        return Response()
    monkeypatch.setattr(recovery_mail.requests, 'post', post)
    recovery_mail.deliver_reset_email('recipient@example.com', '012345', 'en')
    assert len(calls) == 1
    assert 'Password recovery email delivery failed' in caplog.text


def test_gmail_recovery_http_request_works_without_smtp(client, recovery, monkeypatch):
    configure(monkeypatch)
    response = client.post('/auth/forgot-password', json={'email': recovery[0]})
    assert response.status_code == 202
    assert len(recovery[1]) == 1
