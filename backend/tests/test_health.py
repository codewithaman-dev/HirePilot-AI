"""Tests for /health, /api/v1/health, /api/v1/health/db, Settings validation, and Request-ID middleware."""

from __future__ import annotations

from uuid import UUID

import httpx
import pytest
from pydantic import ValidationError

from app.core.config import Settings
from tests.conftest import build_test_client, make_test_settings


def test_health_unconfigured_dependencies() -> None:
    settings = make_test_settings(
        SUPABASE_URL="",
        SUPABASE_ANON_KEY="",
        SUPABASE_SERVICE_ROLE_KEY="",
        GEMINI_API_KEY="",
    )
    client = build_test_client(settings)

    for path in ("/health", "/api/v1/health"):
        resp = client.get(path)
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "ok"
        assert body["environment"] == "test"
        assert body["dependencies"]["supabase"]["configured"] is False
        assert body["dependencies"]["supabase"]["status"] == "unconfigured"
        assert body["dependencies"]["database"]["configured"] is False
        assert body["dependencies"]["database"]["status"] == "unconfigured"
        assert body["dependencies"]["gemini"]["configured"] is False
        assert "X-Request-ID" in resp.headers


def test_health_ready_when_supabase_db_and_gemini_configured() -> None:
    settings = make_test_settings(GEMINI_API_KEY="fake-gemini-key-for-test")

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/auth/v1/health":
            return httpx.Response(200, json={"healthy": True})
        if request.url.path == "/rest/v1/organizations":
            return httpx.Response(200, json=[])
        return httpx.Response(404, json={"error": "not found"})

    client = build_test_client(settings, transport_handler=handler)
    resp = client.get("/api/v1/health", headers={"X-Request-ID": "req-12345"})
    assert resp.status_code == 200
    assert resp.headers["X-Request-ID"] == "req-12345"

    body = resp.json()
    assert body["status"] == "ok"
    assert body["dependencies"]["supabase"] == {
        "configured": True,
        "reachable": True,
        "status": "ready",
    }
    assert body["dependencies"]["database"] == {
        "configured": True,
        "reachable": True,
        "status": "ready",
    }
    assert body["dependencies"]["gemini"] == {
        "configured": True,
        "reachable": True,
        "status": "ready",
    }
    serialized = str(body)
    assert settings.supabase_service_role_key not in serialized
    assert "fake-gemini-key-for-test" not in serialized


def test_health_degraded_when_supabase_unreachable() -> None:
    settings = make_test_settings()

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"message": "unavailable"})

    client = build_test_client(settings, transport_handler=handler)
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "degraded"
    assert body["dependencies"]["supabase"]["status"] == "degraded"
    assert body["dependencies"]["database"]["status"] == "degraded"
    assert body["dependencies"]["database"]["reachable"] is False


def test_health_db_states_honest_reporting() -> None:
    unconfigured_client = build_test_client(
        make_test_settings(SUPABASE_URL="", SUPABASE_ANON_KEY="", SUPABASE_SERVICE_ROLE_KEY="")
    )
    resp_unconf = unconfigured_client.get("/api/v1/health/db")
    assert resp_unconf.status_code == 200
    body_unconf = resp_unconf.json()
    assert body_unconf["status"] == "not_configured"
    assert body_unconf["configured"] is False
    assert body_unconf["reachable"] is False
    assert body_unconf["latency_ms"] is None
    assert "checked_at" in body_unconf

    def connected_handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/rest/v1/organizations"
        return httpx.Response(200, json=[])

    connected_client = build_test_client(make_test_settings(), transport_handler=connected_handler)
    resp_conn = connected_client.get("/api/v1/health/db")
    assert resp_conn.status_code == 200
    body_conn = resp_conn.json()
    assert body_conn["status"] == "connected"
    assert body_conn["configured"] is True
    assert body_conn["reachable"] is True
    assert isinstance(body_conn["latency_ms"], int)
    assert body_conn["latency_ms"] >= 1

    def failing_handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused")

    unreachable_client = build_test_client(make_test_settings(), transport_handler=failing_handler)
    resp_unreach = unreachable_client.get("/api/v1/health/db")
    assert resp_unreach.status_code == 200
    body_unreach = resp_unreach.json()
    assert body_unreach["status"] == "unreachable"
    assert body_unreach["configured"] is True
    assert body_unreach["reachable"] is False
    assert "supabase" in body_unreach["detail"].lower()


def test_request_id_sanitization() -> None:
    settings = make_test_settings(SUPABASE_URL="", SUPABASE_ANON_KEY="", SUPABASE_SERVICE_ROLE_KEY="")
    client = build_test_client(settings)

    # Valid bounded ID is preserved
    ok_resp = client.get("/health", headers={"X-Request-ID": "trace_01.abc-xyz"})
    assert ok_resp.headers["X-Request-ID"] == "trace_01.abc-xyz"

    # Malicious or oversized IDs are replaced by a fresh UUID
    for bad_id in ("bad id with spaces", "x" * 65, "req\ninjection"):
        resp = client.get("/health", headers={"X-Request-ID": bad_id})
        returned = resp.headers["X-Request-ID"]
        assert returned != bad_id
        UUID(returned)


def test_openapi_schema_generates_cleanly() -> None:
    settings = make_test_settings()
    client = build_test_client(settings)
    resp = client.get("/openapi.json")
    assert resp.status_code == 200
    schema = resp.json()
    paths = schema["paths"]
    assert "/health" in paths
    assert "/api/v1/health" in paths
    assert "/api/v1/health/db" in paths
    assert "/api/v1/auth/me" in paths
    assert "/api/v1/auth/bootstrap-organization" in paths
    assert "/api/v1/auth/bootstrap-tenant" in paths
    assert "/api/v1/dashboard/overview" in paths
    assert "/api/v1/audit-logs" in paths


def test_settings_parses_comma_separated_and_json_cors_origins() -> None:
    default_settings = Settings(_env_file=None)
    assert default_settings.cors_origins == ["http://localhost:3000", "http://127.0.0.1:3000"]

    csv_settings = make_test_settings(CORS_ORIGINS="http://localhost:3000, https://app.hirepilot.ai")
    assert csv_settings.cors_origins == ["http://localhost:3000", "https://app.hirepilot.ai"]

    json_settings = make_test_settings(CORS_ORIGINS='["http://localhost:3000"]')
    assert json_settings.cors_origins == ["http://localhost:3000"]


def test_settings_rejects_wildcard_cors_and_invalid_supabase_url() -> None:
    with pytest.raises(ValidationError):
        make_test_settings(CORS_ORIGINS="*")

    with pytest.raises(ValidationError):
        make_test_settings(CORS_ORIGINS="http://localhost:3000,*")

    with pytest.raises(ValidationError):
        make_test_settings(SUPABASE_URL="ftp://invalid.supabase.co")


def test_settings_rejects_env_example_placeholder_secrets() -> None:
    settings = make_test_settings(
        SUPABASE_URL="https://your-project-ref.supabase.co",
        SUPABASE_ANON_KEY="your-supabase-anon-key",
        SUPABASE_SERVICE_ROLE_KEY="your-supabase-service-role-key",
        SUPABASE_JWT_SECRET="your-supabase-jwt-secret",
        GEMINI_API_KEY="your-gemini-api-key",
    )
    assert settings.supabase_url == ""
    assert settings.supabase_anon_key == ""
    assert settings.supabase_service_role_key == ""
    assert settings.supabase_jwt_secret == ""
    assert settings.gemini_api_key == ""
    assert settings.is_supabase_configured is False
    assert settings.is_supabase_admin_configured is False
    assert settings.is_gemini_configured is False


def test_settings_ignores_ambient_debug_env(monkeypatch) -> None:
    monkeypatch.setenv("DEBUG", "WARN")
    settings = Settings(_env_file=None)
    assert settings.debug is False
