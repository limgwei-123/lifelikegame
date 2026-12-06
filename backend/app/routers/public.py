from fastapi import APIRouter

from app.auth.router import router as auth_router
from app.auth.google_router import router as google_router

router = APIRouter()
router.include_router(auth_router)
router.include_router(google_router)
