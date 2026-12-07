from typing import Protocol
from uuid import UUID
from app.users.models import User
from app.users.schemas import UpdateProfileRequest

class UserServiceInterface(Protocol):

  def get_user_by_id(self, user_id: str) -> User | None:
    ...

  def get_user_by_id_for_update(self, user_id: str) -> User | None:
    ...

  def get_user_by_email(self, email: str) -> User | None:
    ...

  def is_email_registered(self, email: str) -> bool:
    ...

  def lock_registration_email(self, email: str) -> None:
    ...
  def update_user_point(self, user_id: str, delta: int) -> User:
    ...

  def create_user(self, email: str, password_hash: str, username: str | None = None) -> User:
    ...

  def get_authenticated_user_for_update(self, user_id: str | UUID, auth_version: int) -> User:
    ...

  def update_profile(self, user_id: str | UUID, auth_version: int, payload: UpdateProfileRequest) -> User:
    ...

  def update_password(self, user: User, password_hash: str) -> None:
    ...

  def get_user_by_login(self, identifier: str) -> User | None:
    ...

  def is_username_registered(self, username: str) -> bool:
    ...

  def has_google_identity(self, user_id: str | UUID) -> bool:
    ...

  def set_initial_credentials(self, user: User, username: str, password_hash: str) -> None:
    ...
