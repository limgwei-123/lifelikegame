from sqlalchemy.orm import Session
from sqlalchemy import select, func, text
import hashlib

from app.users.models import User


class UserRepository:
    def __init__(self, db: Session):
        self.db = db

    def get_by_email(self, email: str) -> User | None:
        result = self.db.execute(
            select(User).where(User.email == email, User.deleted_at.is_(None))
        )
        return result.scalar_one_or_none()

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
