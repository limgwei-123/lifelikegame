from fastapi import Depends
from sqlalchemy.orm import Session

from app.auth.google_provider import GoogleTokenVerifier
from app.auth.google_repository import GoogleIdentityRepository
from app.auth.google_service import GoogleAuthService
from app.core.config import get_settings
from app.db import get_db
from app.users.repository import UserRepository


def get_google_verifier() -> GoogleTokenVerifier:
    return GoogleTokenVerifier(get_settings().google_web_client_id)


def build_google_service(db: Session, verifier: GoogleTokenVerifier) -> GoogleAuthService:
    return GoogleAuthService(UserRepository(db), GoogleIdentityRepository(db), verifier)


def get_google_service(db: Session = Depends(get_db, scope='function'),
                       verifier: GoogleTokenVerifier = Depends(get_google_verifier)) -> GoogleAuthService:
    return build_google_service(db, verifier)
