from sqlalchemy import ForeignKey, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column
from uuid import UUID as UUIDValue

from app.db import Base


class GoogleIdentity(Base):
    __tablename__ = 'google_identities'
    __table_args__ = (UniqueConstraint('subject', name='uq_google_identities_subject'),)
    user_id: Mapped[UUIDValue] = mapped_column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    subject: Mapped[str] = mapped_column(String(255), nullable=False)
    avatar_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
