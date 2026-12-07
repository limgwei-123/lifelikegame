from sqlalchemy.orm import Session
from sqlalchemy import select, func, text, delete
import hashlib

from app.users.models import User


class UserRepository:
    def __init__(self, db: Session):
        self.db = db

    def get_by_email(self, email: str) -> User | None:
        result = self.db.execute(
            select(User).where(func.lower(User.email) == email.strip().lower(), User.deleted_at.is_(None))
        )
        return result.scalar_one_or_none()

    def get_by_login(self, identifier: str) -> User | None:
        value = identifier.strip().lower()
        column = User.email if '@' in value else User.username
        return self.db.scalar(select(User).where(func.lower(column) == value, User.deleted_at.is_(None)))

    def username_registered(self, username: str) -> bool:
        return self.db.scalar(select(User.id).where(User.username == username.lower()).limit(1)) is not None

    def has_google_identity(self, user_id) -> bool:
        from app.auth.google_models import GoogleIdentity
        return self.db.get(GoogleIdentity, user_id) is not None

    def create_with_username(self, user: User) -> User:
        with self.db.begin_nested():
            return self.create(user)

    def set_initial_credentials(self, user: User, username: str, password_hash: str) -> None:
        with self.db.begin_nested():
            user.username = username
            user.password_hash = password_hash
            user.auth_version += 1
            user.password_reset_digest = None
            user.password_reset_expires_at = None
            user.password_reset_attempts = 0
            self.db.flush()

    def get_by_id(self, user_id: str) -> User | None:
        return self.db.execute(
            select(User).where(User.id == user_id, User.deleted_at.is_(None))
        ).scalar_one_or_none()

    def is_email_registered(self, email: str) -> bool:
        # Deleted accounts retain their email reservation, but cannot log in.
        return self.db.scalar(select(User.id).where(func.lower(User.email) == email.lower()).limit(1)) is not None

    @staticmethod
    def registration_email_lock_key(email: str) -> int:
        value = f'account-email:{email.lower()}'.encode()
        return int.from_bytes(hashlib.sha256(value).digest()[:8], 'big', signed=True)

    def lock_registration_email(self, email: str) -> None:
        self.db.execute(text('SELECT pg_advisory_xact_lock(:key)'),
                        {'key': self.registration_email_lock_key(email)})

    def get_by_id_for_update(self, user_id: str) -> User | None:
        return self.db.execute(
            select(User)
            .where(User.id == user_id, User.deleted_at.is_(None))
            # Account writes do not change user keys. NO KEY UPDATE still
            # serializes balances/profile/passwords, while allowing FK checks
            # from task generation and avoiding a Task/User lock cycle.
            .with_for_update(key_share=True)
            .execution_options(populate_existing=True)
        ).scalar_one_or_none()

    def update_user_point(self, user_id, delta):
        self.db.query(User).filter(User.id == user_id, User.deleted_at.is_(None)).update(
        {User.current_value: User.current_value + delta}
        )
        self.db.flush()
        user = self.get_by_id(user_id)
        return user

    def get_by_id_for_delete(self, user_id) -> User | None:
        # Completion/generation lock Task -> Instance -> User; preserve that
        # order rather than holding User while CASCADE waits on a busy task.
        # Redemption locks User -> Reward, so rewards must not be prelocked.
        from app.tasks.models import Task
        from app.task_instances.models import TaskInstance
        self.db.execute(select(Task.id).where(Task.user_id == user_id).order_by(Task.id)
                        .with_for_update(nowait=True)).all()
        self.db.execute(select(TaskInstance.id).where(TaskInstance.user_id == user_id).order_by(TaskInstance.id)
                        .with_for_update(nowait=True)).all()
        # Exclusive lock prevents new FK-backed writes before the final cascade.
        return self.db.scalar(select(User).where(User.id == user_id, User.deleted_at.is_(None))
                              .with_for_update(nowait=True).execution_options(populate_existing=True))

    def delete_account(self, user: User) -> None:
        # All owned tables cascade. Core DELETE avoids ORM nulling of children.
        self.db.execute(delete(User).where(User.id == user.id))
        self.db.flush()

    def update(self, user: User):
        self.db.add(user)
        self.db.flush()
        self.db.refresh(user)
        return user

    def create(self, user: User) -> User:
        self.db.add(user)
        self.db.flush()
        self.db.refresh(user)
        return user
