import hashlib

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.auth.google_models import GoogleIdentity
from app.users.models import User
from app.users.repository import UserRepository


class GoogleIdentityRepository:
    def __init__(self, db: Session):
        self.db = db

    def lock_identity(self, subject: str, email: str) -> None:
        # Per-identity transaction locks; a common order avoids lock cycles.
        subject_key = int.from_bytes(hashlib.sha256(f'google-sub:{subject}'.encode()).digest()[:8], 'big', signed=True)
        keys = {subject_key, UserRepository.registration_email_lock_key(email)}
        for key in sorted(keys):
            self.db.execute(text('SELECT pg_advisory_xact_lock(:key)'), {'key': key})

    def by_subject(self, subject: str) -> GoogleIdentity | None:
        return self.db.scalar(select(GoogleIdentity).where(GoogleIdentity.subject == subject))

    def by_user(self, user_id) -> GoogleIdentity | None:
        return self.db.get(GoogleIdentity, user_id)

    def email_reserved(self, email: str) -> bool:
        # Include deleted accounts and case variants; never silently merge.
        return UserRepository(self.db).is_email_registered(email)

    def create_account(self, subject: str, email: str) -> User:
        with self.db.begin_nested():
            user = User(email=email, password_hash=None)
            self.db.add(user)
            self.db.flush()
            self.db.add(GoogleIdentity(user_id=user.id, subject=subject))
            self.db.flush()
        return user

    def link(self, user_id, subject: str) -> None:
        with self.db.begin_nested():
            self.db.add(GoogleIdentity(user_id=user_id, subject=subject))
            self.db.flush()

    def remove(self, identity: GoogleIdentity) -> None:
        self.db.delete(identity)
        self.db.flush()

    def update_avatar(self, user_id, avatar_url: str | None) -> None:
        identity = self.by_user(user_id)
        if identity is not None:
            identity.avatar_url = avatar_url
