from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import AnyHttpUrl, Field, SecretStr, TypeAdapter, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[3]

class Settings(BaseSettings):

    app_env: Literal["development", "production"] = "development"
    database_url: str = Field(repr=False)

    jwt_secret: SecretStr
    jwt_alg: str = "HS256"
    access_token_expire_minutes: int = 60

    frontend_url: str | None = None
    google_web_client_id: str | None = Field(default=None, max_length=255)

    @field_validator('google_web_client_id', mode='before')
    @classmethod
    def clean_google_client_id(cls, value):
        return value.strip() or None if isinstance(value, str) else value

    recovery_mail_provider: Literal['smtp', 'gmail_api'] = 'smtp'
    gmail_from: str | None = None
    gmail_client_id: str | None = None
    gmail_client_secret: SecretStr | None = None
    gmail_refresh_token: SecretStr | None = None

    @field_validator('gmail_from', 'gmail_client_id', 'gmail_client_secret', 'gmail_refresh_token', mode='before')
    @classmethod
    def clean_gmail_settings(cls, value):
        return value.strip() or None if isinstance(value, str) else value

    @property
    def recovery_mail_configured(self) -> bool:
        if self.recovery_mail_provider == 'gmail_api':
            return bool(self.gmail_from and self.gmail_client_id
                        and self.gmail_client_secret and self.gmail_refresh_token)
        return bool(self.smtp_host and self.smtp_from)

    smtp_host: str | None = None
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_from: str | None = None
    smtp_username: str | None = None
    smtp_password: SecretStr | None = None
    smtp_security: Literal['starttls', 'ssl', 'plain'] = 'starttls'

    @model_validator(mode='after')
    def validate_recovery(self):
        if self.recovery_mail_provider == 'gmail_api' and not self.recovery_mail_configured:
            raise ValueError('Gmail API requires GMAIL_FROM, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET and GMAIL_REFRESH_TOKEN')
        if self.gmail_from:
            # Accept a single mailbox only; never allow injected MIME headers.
            from pydantic import EmailStr
            self.gmail_from = str(TypeAdapter(EmailStr).validate_python(self.gmail_from))
        if self.app_env == 'production' and self.smtp_host and self.smtp_security == 'plain':
            raise ValueError('Production SMTP must use TLS')
        if bool(self.smtp_username) != bool(self.smtp_password):
            raise ValueError('SMTP_USERNAME and SMTP_PASSWORD must be configured together')
        if self.smtp_from and ('\r' in self.smtp_from or '\n' in self.smtp_from):
            raise ValueError('Invalid SMTP_FROM')
        return self

    timezone: str = "Asia/Kuala_Lumpur"
    scheduler_enabled: bool = True

    login_requests_per_minute: int = Field(default=10, gt=0)
    signup_requests_per_hour: int = Field(default=10, gt=0)
    ai_requests_per_minute: int = Field(default=3, gt=0)

    ai_provider: str = "gemini"
    ai_daily_request_limit: int = Field(default=10, gt=0)
    ai_price_profiles: str | None = None
    ai_api_key: SecretStr | None = None
    ai_model: str | None = None

    @model_validator(mode="after")
    def validate_production(self):
        if self.app_env == "production":
            if len(self.jwt_secret.get_secret_value().strip()) < 32:
                raise ValueError("Production JWT_SECRET must contain at least 32 characters")
            TypeAdapter(AnyHttpUrl).validate_python(self.frontend_url or "")
            origin = urlsplit(self.frontend_url or "")
            if (origin.scheme != "https" or not origin.hostname or "*" in origin.netloc
                    or origin.username or origin.password or origin.path not in ("", "/")
                    or origin.query or origin.fragment):
                raise ValueError("Production FRONTEND_URL must be a single HTTPS origin")
        return self

    @property
    def cors_origins(self) -> list[str]:
        origins = [] if self.app_env == "production" else ["http://localhost:5173", "http://localhost:3000"]
        if self.frontend_url:
            origins.append(self.frontend_url.rstrip("/"))
        return origins

    model_config = SettingsConfigDict(
        env_file = PROJECT_ROOT / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
        hide_input_in_errors=True,
    )

@lru_cache
def get_settings() -> Settings:
    return Settings()
