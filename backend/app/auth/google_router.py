from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, ConfigDict, Field, SecretStr

from app.auth.dependencies import get_current_user
from app.auth.google_dependencies import get_google_service
from app.auth.google_service import GoogleAuthService
from app.auth.schemas import TokenResponse
from app.auth.security import create_access_token
from app.core.rate_limiting import limit_login, require_google_link

router = APIRouter(prefix='/auth', tags=['auth'])


class GoogleLoginRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    id_token: SecretStr = Field(min_length=1, max_length=8192)


class GoogleLinkRequest(GoogleLoginRequest):
    # Accepted only for compatibility with older APKs; no repeat password needed.
    current_password: SecretStr | None = None


@router.post('/google', response_model=TokenResponse, dependencies=[Depends(limit_login)])
def google_login(payload: GoogleLoginRequest, service: GoogleAuthService = Depends(get_google_service)):
    user = service.sign_in(payload.id_token.get_secret_value())
    return TokenResponse(access_token=create_access_token(str(user.id), auth_version=user.auth_version))


@router.post('/google/link', status_code=204)
def google_link(payload: GoogleLinkRequest, user=Depends(require_google_link),
                service: GoogleAuthService = Depends(get_google_service)):
    service.link(user.id, user.auth_version, payload.id_token.get_secret_value())
    return Response(status_code=204)


@router.delete('/google/link', status_code=204)
def google_unlink(user=Depends(require_google_link), service: GoogleAuthService = Depends(get_google_service)):
    service.unlink(user.id, user.auth_version)
    return Response(status_code=204)


@router.get('/methods')
def auth_methods(user=Depends(get_current_user), service: GoogleAuthService = Depends(get_google_service)):
    return service.methods(user)


@router.post('/google/delete-account', status_code=204)
def google_delete_account(payload: GoogleLoginRequest, user=Depends(require_google_link),
                          service: GoogleAuthService = Depends(get_google_service)):
    service.delete_passwordless_account(user.id, user.auth_version, payload.id_token.get_secret_value())
    return Response(status_code=204)
