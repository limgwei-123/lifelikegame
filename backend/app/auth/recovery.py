"""Recovery shares the account lock and the request-owned transaction."""
from datetime import datetime, timedelta, timezone
import hmac
import secrets

from fastapi import BackgroundTasks
from sqlalchemy.orm import Session

from app.auth.recovery_mail import deliver_reset_email
from app.auth.security import hash_password
from app.core.config import get_settings
from app.errors.exception import AppError
from app.users.dependencies import build_user_service

CODE_LIFETIME = timedelta(minutes=10)
RESEND_INTERVAL = timedelta(seconds=60)
MAX_ATTEMPTS = 5
GRANT_LIFETIME = timedelta(minutes=5)


class RecoveryUnavailable(AppError):
    code = 'PASSWORD_RECOVERY_UNAVAILABLE'
    status_code = 503
    default_message = 'Password recovery is not configured'


def require_recovery_config() -> None:
    settings = get_settings()
    if not (settings.smtp_host and settings.smtp_from):
        raise RecoveryUnavailable()


def code_digest(user_id, code: str) -> str:
    # A plain hash of six digits is trivial to enumerate after a DB leak.
    key = get_settings().jwt_secret.get_secret_value().encode()
    return hmac.new(key, f'password-recovery:{user_id}:{code}'.encode(), 'sha256').hexdigest()


def grant_digest(user_id, token: str) -> str:
    key = get_settings().jwt_secret.get_secret_value().encode()
    return hmac.new(key, f'password-reset-grant:{user_id}:{token}'.encode(), 'sha256').hexdigest()


def request_password_reset(db: Session, email: str, language: str, background: BackgroundTasks) -> None:
    users = build_user_service(db)
    user = users.get_user_by_email(email)
    if user is None or user.password_hash is None:
        return
    user = users.get_user_by_id_for_update(user.id)
    if user is None or user.password_hash is None:
        return
    now = datetime.now(timezone.utc)
    if user.password_reset_sent_at is not None and now < user.password_reset_sent_at + RESEND_INTERVAL:
        return
    code = f'{secrets.randbelow(1_000_000):06d}'
    while hmac.compare_digest(code_digest(user.id, code), user.password_reset_digest or ''):
        code = f'{secrets.randbelow(1_000_000):06d}'
    user.password_reset_digest = code_digest(user.id, code)
    user.password_reset_expires_at = now + CODE_LIFETIME
    user.password_reset_sent_at = now
    user.password_reset_attempts = 0
    db.flush()
    # get_db(scope='function') commits before BackgroundTasks execute.
    background.add_task(deliver_reset_email, user.email, code, language)


def verify_reset_code(db: Session, email: str, code: str) -> str | None:
    users = build_user_service(db)
    user = users.get_user_by_email(email)
    if user is None:
        return None
    user = users.get_user_by_id_for_update(user.id)
    if (user is None or user.password_hash is None or not user.password_reset_digest or user.password_reset_expires_at is None
            or user.password_reset_expires_at <= datetime.now(timezone.utc)
            or user.password_reset_attempts >= MAX_ATTEMPTS):
        return None
    if not hmac.compare_digest(user.password_reset_digest, code_digest(user.id, code)):
        user.password_reset_attempts += 1
        db.flush()
        # Returning allows the request UoW to commit the failed-guess counter.
        return None
    token = secrets.token_urlsafe(32)
    # Atomically consume the code and replace it with a capability for password
    # reset only. Domain separation prevents either format validating as the other.
    user.password_reset_digest = grant_digest(user.id, token)
    user.password_reset_expires_at = datetime.now(timezone.utc) + GRANT_LIFETIME
    user.password_reset_attempts = MAX_ATTEMPTS  # close the code-verification stage
    db.flush()
    return token


def reset_password(db: Session, email: str, token: str, password: str) -> bool:
    users = build_user_service(db)
    user = users.get_user_by_email(email)
    if user is None:
        return False
    user = users.get_user_by_id_for_update(user.id)
    if (user is None or user.password_hash is None or not user.password_reset_digest or user.password_reset_expires_at is None
            or user.password_reset_expires_at <= datetime.now(timezone.utc)
            or not hmac.compare_digest(user.password_reset_digest, grant_digest(user.id, token))):
        return False
    users.update_password(user, hash_password(password))
    return True
