
from app.auth.security import hash_password, verify_password
from uuid import UUID
from app.users.interfaces import UserServiceInterface
from app.errors.exception import ConflictError, PermissionDeniedError
from app.auth.errors import PasswordNotSetError
from app.auth.usernames import normalize_username
from sqlalchemy.exc import IntegrityError
class AuthService:

  def __init__(self, user_service: UserServiceInterface):
    self.user_service = user_service

  def signup_user(self, email: str, password: str, username: str):
    username = normalize_username(username.strip())
    self.user_service.lock_registration_email(email)
    if self.user_service.is_email_registered(email):
      raise ConflictError("Email already registered")
    if self.user_service.is_username_registered(username):
      raise ConflictError('Username already registered')

    password_hash = hash_password(password)

    try:
      user = self.user_service.create_user(email=email, password_hash=password_hash, username=username)
    except IntegrityError as error:
      if getattr(error.orig, 'pgcode', None) != '23505':
        raise
      raise ConflictError('Email or username already registered') from None

    return user

  def authenticate_user(self, email: str, password: str):
    user = self.user_service.get_user_by_login(email)
    if not user or user.password_hash is None:
      return None

    if not verify_password(password, user.password_hash):
      return None

    return user

  def set_password(self, user_id: str | UUID, auth_version: int, username: str, new_password: str) -> None:
    username = normalize_username(username.strip())
    user = self.user_service.get_authenticated_user_for_update(user_id, auth_version)
    if user.password_hash is not None:
      raise ConflictError('Password already set; use change password')
    if not self.user_service.has_google_identity(user.id):
      raise PermissionDeniedError('Google login required')
    if user.username is not None and user.username != username:
      raise ConflictError('Username cannot be replaced')
    if user.username is None and self.user_service.is_username_registered(username):
      raise ConflictError('Username already registered')
    try:
      self.user_service.set_initial_credentials(user, username, hash_password(new_password))
    except IntegrityError as error:
      if getattr(error.orig, 'pgcode', None) != '23505':
        raise
      raise ConflictError('Username already registered') from None

  def change_password(self, user_id: str | UUID, auth_version: int, current_password: str, new_password: str) -> None:
    user = self.user_service.get_authenticated_user_for_update(user_id, auth_version)
    if user.password_hash is None:
      raise PasswordNotSetError()
    try:
      matches = verify_password(current_password, user.password_hash)
    except ValueError:
      matches = False
    if not matches:
      raise PermissionDeniedError('Current password is incorrect')
    self.user_service.update_password(user, hash_password(new_password))
