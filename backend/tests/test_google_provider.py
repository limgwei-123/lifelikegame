"""Exercise Google SDK verification using real RSA signatures and local certs."""
from datetime import datetime, timedelta, timezone
import json
import time

import pytest
import requests
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
from jose import jwt

CLIENT_ID = '123456789-test.apps.googleusercontent.com'


@pytest.fixture
def issuer(monkeypatch):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, 'Local verification test')])
    now = datetime.now(timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
            .serial_number(x509.random_serial_number()).not_valid_before(now - timedelta(days=1))
            .not_valid_after(now + timedelta(days=1)).sign(key, hashes.SHA256()))
    certs = json.dumps({'test-key': cert.public_bytes(serialization.Encoding.PEM).decode()}).encode()
    calls = []
    def send(session, request, **kwargs):
        assert request.url == 'https://www.googleapis.com/oauth2/v1/certs'
        assert kwargs['timeout'] <= 10
        assert kwargs['verify'] is True
        calls.append(request.url)
        response = requests.Response()
        response.status_code, response._content = 200, certs
        return response
    monkeypatch.setattr(requests.Session, 'send', send)
    private = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    def token(**changes):
        claims = dict(iss='https://accounts.google.com', aud=CLIENT_ID, sub='google-stable-subject',
                      email='verified@example.com', email_verified=True, iat=int(time.time()), exp=int(time.time()) + 300)
        claims.update(changes)
        return jwt.encode(claims, private, algorithm='RS256', headers={'kid': 'test-key'})
    return token, calls


def test_valid_signed_google_token_returns_only_validated_identity(issuer):
    from app.auth.google_provider import GoogleTokenVerifier
    token, calls = issuer
    account = GoogleTokenVerifier(CLIENT_ID).verify(token())
    assert account.subject == 'google-stable-subject' and account.email == 'verified@example.com'
    assert len(calls) == 1


@pytest.mark.parametrize('picture,expected', [
    ('https://lh3.googleusercontent.com/a/photo=s96-c', 'https://lh3.googleusercontent.com/a/photo=s96-c'),
    (None, None), ('http://lh3.googleusercontent.com/a', None),
    ('https://evil.example/photo', None), ('https://googleusercontent.com.evil.example/a', None),
    ('https://user@lh3.googleusercontent.com/a', None), ('https://lh3.googleusercontent.com:444/a', None),
    ('https://lh3.googleusercontent.com/a\n', None), (123, None),
])
def test_google_avatar_uses_only_safe_verified_picture_claim(issuer, picture, expected):
    from app.auth.google_provider import GoogleTokenVerifier
    token, _ = issuer
    assert GoogleTokenVerifier(CLIENT_ID).verify(token(picture=picture)).avatar_url == expected


@pytest.mark.parametrize('changes', [
    {'aud': 'another-project.apps.googleusercontent.com'}, {'iss': 'https://attacker.example.com'},
    {'exp': int(time.time()) - 100}, {'iat': int(time.time()) + 1000},
    {'email_verified': False}, {'email_verified': 'true'}, {'sub': ''}, {'sub': 'x' * 256}, {'sub': 'bad\x00subject'},
    {'email': 'not-an-email'}, {'email': None},
])
def test_invalid_claims_are_rejected_without_echoing_token(issuer, changes):
    from app.auth.google_provider import GoogleTokenVerifier
    from app.auth.errors import GoogleInvalidTokenError
    token, _ = issuer
    raw = token(**changes)
    with pytest.raises(GoogleInvalidTokenError) as error:
        GoogleTokenVerifier(CLIENT_ID).verify(raw)
    assert raw not in str(error.value)


def test_bad_signature_and_non_google_token_fail_closed(issuer):
    from app.auth.google_provider import GoogleTokenVerifier
    from app.auth.errors import GoogleInvalidTokenError
    token, _ = issuer
    raw = token()
    parts = raw.split('.')
    parts[-1] = ('A' if parts[-1][0] != 'A' else 'B') + parts[-1][1:]
    for invalid in ['.'.join(parts), 'not-a-jwt', jwt.encode({'aud': CLIENT_ID}, 'attacker', algorithm='HS256')]:
        with pytest.raises(GoogleInvalidTokenError):
            GoogleTokenVerifier(CLIENT_ID).verify(invalid)


def test_missing_configuration_does_not_fetch_signing_keys(monkeypatch):
    from app.auth.google_provider import GoogleTokenVerifier
    from app.auth.errors import GoogleConfigurationError
    monkeypatch.setattr(requests.Session, 'send', lambda *args, **kwargs: pytest.fail('Must not fetch with missing audience'))
    with pytest.raises(GoogleConfigurationError):
        GoogleTokenVerifier(None).verify('private-token')


def test_network_outage_is_unavailable_and_does_not_echo_exception(issuer, monkeypatch):
    from app.auth.google_provider import GoogleTokenVerifier
    from app.auth.errors import GoogleUnavailableError
    def fail(*args, **kwargs): raise requests.Timeout('private network data')
    monkeypatch.setattr(requests.Session, 'send', fail)
    token, _ = issuer
    with pytest.raises(GoogleUnavailableError) as error:
        GoogleTokenVerifier(CLIENT_ID).verify(token())
    assert 'private network data' not in str(error.value)
