"""Shared pytest fixtures and helpers."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4

import warnings

import httpx
import jwt
import pytest
from fastapi.testclient import TestClient

# Silence upstream langgraph import-time warning AFTER langchain_core installs its default filter.
try:
    from langchain_core._api.deprecation import LangChainPendingDeprecationWarning

    warnings.filterwarnings(
        "ignore",
        message=r".*allowed_objects.*",
        category=LangChainPendingDeprecationWarning,
    )
except ImportError:
    pass

from app.core.config import Settings, get_settings
from app.core.supabase import SupabaseClient, get_supabase_client
from app.main import create_app

TEST_JWT_SECRET = "test-super-secret-jwt-key-with-at-least-32-bytes"
TEST_SUPABASE_URL = "https://example.supabase.co"
TEST_ANON_KEY = "test-anon-key"
TEST_SERVICE_ROLE_KEY = "test-service-role-key"


def make_test_settings(**overrides: Any) -> Settings:
    """Create isolated Settings without reading local .env files."""
    defaults: dict[str, Any] = {
        "ENVIRONMENT": "test",
        "SUPABASE_URL": TEST_SUPABASE_URL,
        "SUPABASE_ANON_KEY": TEST_ANON_KEY,
        "SUPABASE_SERVICE_ROLE_KEY": TEST_SERVICE_ROLE_KEY,
        "SUPABASE_JWT_SECRET": TEST_JWT_SECRET,
        "SUPABASE_JWT_AUDIENCE": "authenticated",
        "GEMINI_API_KEY": "",
        "GOOGLE_CALENDAR_ACCESS_TOKEN": "",
        "GOOGLE_CALENDAR_CREDENTIALS": "",
        "GOOGLE_CALENDAR_ID": "",
        "GOOGLE_CLIENT_ID": "",
        "GOOGLE_CLIENT_SECRET": "",
        "TOKEN_ENCRYPTION_KEY": "",
        "RESEND_API_KEY": "",
        "EMAIL_FROM": "",
        "SENTRY_DSN": "",
        "MAX_UPLOAD_MB": 5,
    }
    defaults.update(overrides)
    return Settings(_env_file=None, **defaults)


@pytest.fixture(autouse=True)
def _isolate_live_integration_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """Prevent tests from reading live external credentials from local .env."""
    for var in (
        "GOOGLE_CALENDAR_ACCESS_TOKEN",
        "GOOGLE_CALENDAR_CREDENTIALS",
        "GOOGLE_CALENDAR_ID",
        "GOOGLE_CLIENT_ID",
        "GOOGLE_CLIENT_SECRET",
        "TOKEN_ENCRYPTION_KEY",
        "RESEND_API_KEY",
        "EMAIL_FROM",
        "SENTRY_DSN",
    ):
        monkeypatch.setenv(var, "")
    get_settings.cache_clear()


def mint_jwt(
    *,
    sub: str | None = None,
    email: str = "recruiter@example.com",
    full_name: str = "Alex Recruiter",
    secret: str = TEST_JWT_SECRET,
    audience: str | None = "authenticated",
    algorithm: str = "HS256",
    expires_delta: timedelta = timedelta(hours=1),
    extra_claims: dict[str, Any] | None = None,
) -> str:
    """Mint a signed Supabase-compatible JWT for tests."""
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": sub or str(uuid4()),
        "email": email,
        "user_metadata": {"full_name": full_name},
        "iat": int(now.timestamp()),
        "exp": int((now + expires_delta).timestamp()),
    }
    if audience is not None:
        payload["aud"] = audience
    if extra_claims:
        payload.update(extra_claims)
    return jwt.encode(payload, secret, algorithm=algorithm)


@pytest.fixture
def test_settings() -> Settings:
    return make_test_settings()


def build_test_client(
    settings: Settings,
    transport_handler=None,
) -> TestClient:
    """Create a FastAPI TestClient with overridden settings and optional mocked Supabase transport."""
    app = create_app(settings=settings)
    app.dependency_overrides[get_settings] = lambda: settings

    if transport_handler is not None:
        mock_http = httpx.AsyncClient(transport=httpx.MockTransport(transport_handler))
        app.dependency_overrides[get_supabase_client] = lambda: SupabaseClient(
            settings=settings,
            http_client=mock_http,
        )
    return TestClient(app)
