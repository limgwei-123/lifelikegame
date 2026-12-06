"""Google's SDK verifies signatures and token claims; never store/log raw tokens."""
from dataclasses import dataclass
from urllib.parse import urlsplit

from google.auth.exceptions import GoogleAuthError, TransportError
from google.auth.transport.requests import Request
from google.oauth2 import id_token
from pydantic import EmailStr, TypeAdapter
import requests

from app.auth.errors import GoogleConfigurationError, GoogleInvalidTokenError, GoogleUnavailableError

EMAIL = TypeAdapter(EmailStr)


def google_avatar_url(value) -> str | None:
    if not isinstance(value, str) or not value or len(value) > 2048 or any(c.isspace() or ord(c) < 32 for c in value):
        return None
    try:
        url = urlsplit(value)
        host = url.hostname or ''
        if (url.scheme == 'https' and (host == 'googleusercontent.com' or host.endswith('.googleusercontent.com'))
                and url.port in (None, 443) and url.username is None and url.password is None):
            return value
    except ValueError:
        pass
    return None


@dataclass(frozen=True)
class GoogleAccount:
    subject: str
    email: str
    avatar_url: str | None = None


class BoundedGoogleRequest(Request):
    def __call__(self, *args, **kwargs):
        kwargs['timeout'] = 8
        return super().__call__(*args, **kwargs)


class GoogleTokenVerifier:
    def __init__(self, client_id: str | None):
        self.client_id = client_id

    def verify(self, token: str) -> GoogleAccount:
        if not self.client_id:
            raise GoogleConfigurationError()
        try:
            with requests.Session() as session:
                claims = id_token.verify_oauth2_token(token, BoundedGoogleRequest(session=session), self.client_id)
            subject = claims.get('sub')
            if (claims.get('email_verified') is not True or claims.get('aud') != self.client_id
                    or not isinstance(subject, str) or not subject or len(subject) > 255
                    or any(not 33 <= ord(char) <= 126 for char in subject)):
                raise GoogleInvalidTokenError()
            email = str(EMAIL.validate_python(claims.get('email'))).lower()
            return GoogleAccount(subject=subject, email=email, avatar_url=google_avatar_url(claims.get('picture')))
        except (TransportError, requests.RequestException):
            raise GoogleUnavailableError() from None
        except (GoogleAuthError, ValueError, TypeError, KeyError):
            raise GoogleInvalidTokenError() from None
