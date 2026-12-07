from pydantic import BaseModel, EmailStr, Field, ConfigDict, SecretStr, field_validator
import uuid
from typing import Literal
import re
from app.auth.usernames import Username

class SignupRequest(BaseModel):
  username: Username
  email: EmailStr
  password: str

class LoginRequest(BaseModel):
  # Wire-compatible with old clients; accepts email or username.
  email: str = Field(min_length=1, max_length=255)
  password: str


class SetPasswordRequest(BaseModel):
  model_config = ConfigDict(extra='forbid')
  username: Username
  new_password: SecretStr = Field(min_length=8, max_length=128)

  @field_validator('new_password')
  @classmethod
  def nonblank_password(cls, value):
    if not value.get_secret_value().strip():
      raise ValueError('Password must not be blank')
    return value

class TokenResponse(BaseModel):
  model_config = ConfigDict(from_attributes=True)

  access_token: str
  token_type: str = "bearer"


class ChangePasswordRequest(BaseModel):
  model_config = ConfigDict(extra='forbid')

  current_password: SecretStr = Field(min_length=1)
  new_password: SecretStr = Field(min_length=8, max_length=128)

  @field_validator('new_password')
  @classmethod
  def nonblank_password(cls, value):
    if not value.get_secret_value().strip():
      raise ValueError('Password must not be blank')
    return value


class ForgotPasswordRequest(BaseModel):
  model_config = ConfigDict(extra='forbid')
  email: EmailStr
  language: Literal['zh-CN', 'en'] = 'en'


class VerifyResetCodeRequest(BaseModel):
  model_config = ConfigDict(extra='forbid')
  email: EmailStr
  code: SecretStr = Field(min_length=6, max_length=6)

  @field_validator('code')
  @classmethod
  def six_digits(cls, value):
    if not re.fullmatch(r'[0-9]{6}', value.get_secret_value()):
      raise ValueError('Code must contain six digits')
    return value


class ResetPasswordRequest(BaseModel):
  model_config = ConfigDict(extra='forbid')
  email: EmailStr
  reset_token: SecretStr = Field(min_length=43, max_length=43)
  new_password: SecretStr = Field(min_length=8, max_length=128)

  @field_validator('new_password')
  @classmethod
  def nonblank_password(cls, value):
    if not value.get_secret_value().strip():
      raise ValueError('Password must not be blank')
    return value
