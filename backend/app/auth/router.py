from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status, Response
import hashlib
from limits import RateLimitItemPerMinute
from sqlalchemy.orm import Session

from app.auth.schemas import LoginRequest, SignupRequest, TokenResponse, ChangePasswordRequest, SetPasswordRequest
from app.users.schemas import UserMeResponse

from app.auth.security import create_access_token
from app.auth.dependencies import get_auth_service, get_account_auth_service
from app.auth.interfaces import AuthServiceInterface
from app.core.rate_limiting import limit_login, limit_signup, require_password_change
from app.core.rate_limiting import limit_recovery, limit_reset, get_request_limiter, RequestRateLimiter, RequestRateLimitedError
from app.auth.schemas import ForgotPasswordRequest, ResetPasswordRequest, VerifyResetCodeRequest
from app.auth.recovery import request_password_reset, reset_password, verify_reset_code, require_recovery_config
from app.db import get_db
from fastapi.responses import JSONResponse


router = APIRouter(prefix="/auth", tags=["auth"])

@router.post(
  "/signup",
  response_model=UserMeResponse,
  status_code=status.HTTP_201_CREATED,
  dependencies=[Depends(limit_signup)],
)
def signup(payload: SignupRequest, auth_service: AuthServiceInterface = Depends(get_auth_service)):

  user = auth_service.signup_user(
      email=payload.email,
      password=payload.password,
      username=payload.username,
    )

  return UserMeResponse.model_validate(user)

@router.post("/login", response_model=TokenResponse, dependencies=[Depends(limit_login)])
def login(payload: LoginRequest, auth_service: AuthServiceInterface = Depends(get_auth_service)):
  user = auth_service.authenticate_user(
    email=payload.email,
    password=payload.password
  )

  if user is None:
    raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

  token = create_access_token(sub=str(user.id), auth_version=user.auth_version)

  return TokenResponse(
    access_token=token,
    token_type="bearer"
  )


@router.post('/set-password', status_code=status.HTTP_204_NO_CONTENT)
def set_password(payload: SetPasswordRequest, current_user=Depends(require_password_change),
                 auth_service: AuthServiceInterface = Depends(get_account_auth_service)):
  auth_service.set_password(current_user.id, current_user.auth_version,
                            payload.username, payload.new_password.get_secret_value())
  return Response(status_code=204)


@router.post('/change-password', status_code=status.HTTP_204_NO_CONTENT)
def change_password(payload: ChangePasswordRequest, current_user=Depends(require_password_change),
                    auth_service: AuthServiceInterface = Depends(get_account_auth_service)):
  auth_service.change_password(current_user.id, current_user.auth_version,
                               payload.current_password.get_secret_value(), payload.new_password.get_secret_value())
  return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post('/forgot-password', status_code=202, dependencies=[Depends(limit_recovery), Depends(require_recovery_config)])
def forgot_password(payload: ForgotPasswordRequest, background: BackgroundTasks,
                    db: Session = Depends(get_db, scope='function'),
                    limiter: RequestRateLimiter = Depends(get_request_limiter)):
  # Throttle all submitted addresses identically, without keeping PII in keys.
  key = hashlib.sha256(str(payload.email).casefold().encode()).hexdigest()
  try:
    limiter.check('recovery-email', key, RateLimitItemPerMinute(1))
  except RequestRateLimitedError:
    return {'message': 'If this account exists, a password reset email will be sent.'}
  request_password_reset(db, str(payload.email), payload.language, background)
  return {'message': 'If this account exists, a password reset email will be sent.'}


@router.post('/verify-reset-code', dependencies=[Depends(limit_reset)])
def verify_recovery_code(payload: VerifyResetCodeRequest, db: Session = Depends(get_db, scope='function')):
  token = verify_reset_code(db, str(payload.email), payload.code.get_secret_value())
  if token is None:
    # Raising here would roll back the persistent failed-guess count.
    return JSONResponse(status_code=400, content={'code': 'PASSWORD_RESET_INVALID', 'message': 'Recovery code is invalid or expired', 'details': {}})
  return JSONResponse(content={'reset_token': token}, headers={'Cache-Control': 'no-store', 'Pragma': 'no-cache'})


@router.post('/reset-password', status_code=204, dependencies=[Depends(limit_reset)])
def recover_password(payload: ResetPasswordRequest, db: Session = Depends(get_db, scope='function')):
  if not reset_password(db, str(payload.email), payload.reset_token.get_secret_value(), payload.new_password.get_secret_value()):
    return JSONResponse(status_code=400, content={'code': 'PASSWORD_RESET_EXPIRED', 'message': 'Password reset authorization is invalid or expired', 'details': {}})
  return Response(status_code=204)
