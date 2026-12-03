from fastapi import APIRouter, Depends, Query

from app.auth.dependencies import get_current_user
from app.progress.dependencies import get_progress_service
from app.progress.schemas import ActivityResponse, ProgressResponse
from app.progress.service import ProgressService


router = APIRouter(prefix='/progress', tags=['progress'])


@router.get('', response_model=ProgressResponse)
def get_player_progress(
    current_user=Depends(get_current_user),
    progress_service: ProgressService = Depends(get_progress_service),
):
    return progress_service.get_progress(current_user.id)


@router.get('/activity', response_model=ActivityResponse)
def get_player_activity(
    year: int = Query(..., ge=1, le=9999),
    month: int = Query(..., ge=1, le=12),
    current_user=Depends(get_current_user),
    progress_service: ProgressService = Depends(get_progress_service),
):
    return progress_service.get_activity(current_user.id, year, month)
