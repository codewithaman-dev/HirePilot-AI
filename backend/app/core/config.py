"""Application configuration loaded from environment variables."""

from functools import lru_cache
from typing import Any

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PLACEHOLDER_CONFIG_VALUES: frozenset[str] = frozenset(
    {
        "https://your-project-ref.supabase.co",
        "your-supabase-anon-key",
        "your-supabase-service-role-key",
        "your-supabase-jwt-secret",
        "your-gemini-api-key",
    }
)


class Settings(BaseSettings):
    """Typed application settings backed by environment variables."""

    app_name: str = "HirePilot AI API"
    app_version: str = "0.1.0"
    environment: str = Field(default="development", alias="ENVIRONMENT")
    app_debug: bool = Field(default=False, alias="APP_DEBUG")

    cors_origins: str | list[str] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"],
        alias="CORS_ORIGINS",
    )

    supabase_url: str = Field(default="", alias="SUPABASE_URL")
    supabase_anon_key: str = Field(default="", alias="SUPABASE_ANON_KEY")
    supabase_service_role_key: str = Field(default="", alias="SUPABASE_SERVICE_ROLE_KEY")
    supabase_jwt_secret: str = Field(default="", alias="SUPABASE_JWT_SECRET")
    supabase_jwt_audience: str = Field(default="authenticated", alias="SUPABASE_JWT_AUDIENCE")

    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")
    gemini_model: str = Field(default="gemini-3.5-flash-lite", alias="GEMINI_MODEL")
    gemini_embedding_model: str = Field(
        default="gemini-embedding-001",
        alias="GEMINI_EMBEDDING_MODEL",
    )
    gemini_embedding_dimensions: int = Field(
        default=768,
        ge=128,
        le=3072,
        alias="GEMINI_EMBEDDING_DIMENSIONS",
    )
    rag_chunk_size: int = Field(
        default=1000,
        ge=200,
        le=4000,
        alias="RAG_CHUNK_SIZE",
    )
    rag_chunk_overlap: int = Field(
        default=150,
        ge=0,
        le=1000,
        alias="RAG_CHUNK_OVERLAP",
    )
    rag_top_k: int = Field(
        default=8,
        ge=1,
        le=30,
        alias="RAG_TOP_K",
    )
    rag_min_similarity: float = Field(
        default=0.66,
        ge=0.0,
        le=1.0,
        alias="RAG_MIN_SIMILARITY",
    )

    max_upload_mb: int = Field(default=10, ge=1, le=50, alias="MAX_UPLOAD_MB")
    request_timeout_seconds: float = Field(
        default=15.0,
        ge=1.0,
        le=120.0,
        alias="REQUEST_TIMEOUT_SECONDS",
    )
    gemini_timeout_seconds: float = Field(
        default=60.0,
        ge=5.0,
        le=180.0,
        alias="GEMINI_TIMEOUT_SECONDS",
    )
    sentry_dsn: str = Field(default="", alias="SENTRY_DSN")
    sentry_environment: str = Field(default="", alias="SENTRY_ENVIRONMENT")
    super_admin_emails: str | list[str] = Field(
        default_factory=list,
        alias="SUPER_ADMIN_EMAILS",
    )

    calendar_provider_enabled: bool = Field(default=True, alias="CALENDAR_PROVIDER_ENABLED")
    google_client_id: str = Field(default="", alias="GOOGLE_CLIENT_ID")
    google_client_secret: str = Field(default="", alias="GOOGLE_CLIENT_SECRET")
    google_oauth_redirect_uri: str = Field(
        default="http://localhost:8000/api/v1/integrations/google-calendar/callback",
        alias="GOOGLE_OAUTH_REDIRECT_URI",
    )
    frontend_app_url: str = Field(default="http://localhost:3000", alias="FRONTEND_APP_URL")
    token_encryption_key: str = Field(default="", alias="TOKEN_ENCRYPTION_KEY")
    google_calendar_access_token: str = Field(default="", alias="GOOGLE_CALENDAR_ACCESS_TOKEN")
    google_calendar_credentials: str = Field(default="", alias="GOOGLE_CALENDAR_CREDENTIALS")
    google_calendar_id: str = Field(default="", alias="GOOGLE_CALENDAR_ID")

    resend_api_key: str = Field(default="", alias="RESEND_API_KEY")
    email_from: str = Field(default="", alias="EMAIL_FROM")

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        populate_by_name=True,
        extra="ignore",
    )

    @field_validator("app_debug", mode="before")
    @classmethod
    def parse_app_debug(cls, value: Any) -> bool:
        if isinstance(value, bool):
            return value
        if isinstance(value, str):
            return value.strip().lower() in {"1", "true", "yes", "on"}
        return bool(value)

    @property
    def debug(self) -> bool:
        return self.app_debug

    @field_validator(
        "supabase_url",
        "supabase_anon_key",
        "supabase_service_role_key",
        "supabase_jwt_secret",
        "gemini_api_key",
        "sentry_dsn",
        "google_client_id",
        "google_client_secret",
        "token_encryption_key",
        mode="before",
    )
    @classmethod
    def reject_placeholder_values(cls, value: Any) -> str:
        if value is None:
            return ""
        cleaned = str(value).strip()
        if cleaned.lower() in PLACEHOLDER_CONFIG_VALUES:
            return ""
        return cleaned

    @field_validator("supabase_url", mode="after")
    @classmethod
    def validate_supabase_url(cls, value: str) -> str:
        if not value:
            return ""
        normalized = value.rstrip("/")
        if not normalized.startswith(("http://", "https://")):
            raise ValueError("SUPABASE_URL must start with http:// or https://")
        return normalized

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: Any) -> list[str]:
        origins: list[str]
        if value is None or value == "":
            origins = ["http://localhost:3000", "http://127.0.0.1:3000"]
        elif isinstance(value, str):
            stripped = value.strip()
            if stripped.startswith("["):
                import json

                parsed = json.loads(stripped)
                if not isinstance(parsed, list):
                    raise ValueError("CORS_ORIGINS JSON must be a list of origins")
                origins = [str(item).strip() for item in parsed if str(item).strip()]
            else:
                origins = [origin.strip() for origin in stripped.split(",") if origin.strip()]
        elif isinstance(value, (list, tuple)):
            origins = [str(origin).strip() for origin in value if str(origin).strip()]
        else:
            raise ValueError("CORS_ORIGINS must be a comma-separated string or list of origins")

        if "*" in origins:
            raise ValueError("CORS_ORIGINS must not contain '*' when allow_credentials=True")
        return origins

    @field_validator("super_admin_emails", mode="before")
    @classmethod
    def parse_super_admin_emails(cls, value: Any) -> list[str]:
        if value is None or value == "":
            return []
        raw_items: list[str]
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                return []
            if stripped.startswith("["):
                import json

                parsed = json.loads(stripped)
                if not isinstance(parsed, list):
                    raise ValueError("SUPER_ADMIN_EMAILS JSON must be a list of emails")
                raw_items = [str(item) for item in parsed]
            else:
                raw_items = stripped.split(",")
        elif isinstance(value, (list, tuple, set)):
            raw_items = [str(item) for item in value]
        else:
            raise ValueError("SUPER_ADMIN_EMAILS must be a comma-separated string or list")
        return sorted({item.strip().lower() for item in raw_items if item and item.strip()})

    @property
    def super_admin_email_set(self) -> frozenset[str]:
        if isinstance(self.super_admin_emails, list):
            return frozenset(item.strip().lower() for item in self.super_admin_emails if item.strip())
        return frozenset(
            item.strip().lower() for item in str(self.super_admin_emails).split(",") if item.strip()
        )

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def is_supabase_configured(self) -> bool:
        return bool(
            self.supabase_url.strip()
            and (self.supabase_service_role_key.strip() or self.supabase_anon_key.strip())
        )

    @property
    def is_supabase_admin_configured(self) -> bool:
        return bool(self.supabase_url.strip() and self.supabase_service_role_key.strip())

    @property
    def is_gemini_configured(self) -> bool:
        return bool(self.gemini_api_key.strip())

    @property
    def is_google_oauth_configured(self) -> bool:
        return bool(
            self.calendar_provider_enabled
            and self.google_client_id.strip()
            and self.google_client_secret.strip()
            and self.google_oauth_redirect_uri.strip()
            and self.token_encryption_key.strip()
        )

    @property
    def jwks_url(self) -> str:
        base = self.supabase_url.strip().rstrip("/")
        if not base:
            return ""
        return f"{base}/auth/v1/.well-known/jwks.json"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
