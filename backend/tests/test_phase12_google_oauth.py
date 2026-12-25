"""TDD tests for Phase 12 secure per-org Google Calendar OAuth 2.0 integration."""

from __future__ import annotations

import hashlib
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse
from uuid import UUID, uuid4

import httpx
import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.supabase import get_supabase_client
from app.main import create_app
from tests.conftest import make_test_settings, mint_jwt

TEST_FERNET_KEY = Fernet.generate_key().decode("ascii")


def _oauth_settings(**overrides: Any):
    defaults = {
        "GOOGLE_CLIENT_ID": "test-client-id.apps.googleusercontent.com",
        "GOOGLE_CLIENT_SECRET": "test-client-secret-value",
        "GOOGLE_OAUTH_REDIRECT_URI": "http://localhost:8000/api/v1/integrations/google-calendar/callback",
        "FRONTEND_APP_URL": "http://localhost:3000",
        "TOKEN_ENCRYPTION_KEY": TEST_FERNET_KEY,
        "GOOGLE_CALENDAR_ACCESS_TOKEN": "",
        "GOOGLE_CALENDAR_ID": "",
    }
    defaults.update(overrides)
    return make_test_settings(**defaults)


class FakeOAuthSupabase:
    """In-memory PostgREST stand-in for calendar OAuth, auth, and audit tables."""

    def __init__(self, *, user_id: str, org_id: str, role: str = "owner") -> None:
        self.user_id = user_id
        self.org_id = org_id
        self.role = role
        self.profiles = [
            {
                "id": user_id,
                "email": f"{role}@example.com",
                "full_name": f"Test {role.title()}",
                "default_organization_id": org_id,
                "is_super_admin": False,
                "account_status": "active",
            }
        ]
        self.organizations = [
            {
                "id": org_id,
                "name": "Acme Corp",
                "slug": "acme-corp",
                "status": "active",
            }
        ]
        self.members = [
            {
                "id": str(uuid4()),
                "organization_id": org_id,
                "user_id": user_id,
                "role": role,
                "status": "active",
            }
        ]
        self.calendar_oauth_states: list[dict[str, Any]] = []
        self.calendar_connections: list[dict[str, Any]] = []
        self.audit_logs: list[dict[str, Any]] = []

    def _table(self, name: str) -> list[dict[str, Any]]:
        mapping = {
            "profiles": self.profiles,
            "organizations": self.organizations,
            "organization_members": self.members,
            "calendar_oauth_states": self.calendar_oauth_states,
            "calendar_connections": self.calendar_connections,
            "audit_logs": self.audit_logs,
        }
        return mapping.setdefault(name, [])

    @staticmethod
    def _matches(row: dict[str, Any], filters: dict[str, str] | list[tuple[str, str]] | None) -> bool:
        if not filters:
            return True
        items = filters.items() if isinstance(filters, dict) else filters
        for key, expr in items:
            if expr.startswith("eq."):
                if str(row.get(key)) != expr[3:]:
                    return False
        return True

    async def select(self, table: str, *, select: str = "*", filters=None, limit: int | None = None, **_: Any):
        rows = [dict(r) for r in self._table(table) if self._matches(r, filters)]
        if limit is not None:
            rows = rows[:limit]
        return rows

    async def insert(self, table: str, payload: dict[str, Any], returning: bool = True, **_: Any):
        row = dict(payload)
        row.setdefault("id", str(uuid4()))
        now = datetime.now(timezone.utc).isoformat()
        row.setdefault("created_at", now)
        row.setdefault("updated_at", now)
        self._table(table).append(row)
        return [dict(row)] if returning else []

    async def upsert(
        self,
        table: str,
        payload: dict[str, Any] | list[dict[str, Any]],
        *,
        on_conflict: str | None = None,
        returning: bool = True,
        **_: Any,
    ):
        items = payload if isinstance(payload, list) else [payload]
        conflict_cols = [c.strip() for c in on_conflict.split(",")] if on_conflict else []
        out: list[dict[str, Any]] = []
        rows = self._table(table)
        now = datetime.now(timezone.utc).isoformat()
        for item in items:
            existing = None
            if conflict_cols:
                for row in rows:
                    if all(str(row.get(c)) == str(item.get(c)) for c in conflict_cols):
                        existing = row
                        break
            if existing is not None:
                existing.update(item)
                existing["updated_at"] = now
                out.append(dict(existing))
            else:
                new_row = dict(item)
                new_row.setdefault("id", str(uuid4()))
                new_row.setdefault("created_at", now)
                new_row.setdefault("updated_at", now)
                rows.append(new_row)
                out.append(dict(new_row))
        return out if returning else []

    async def update(self, table: str, filters, payload: dict[str, Any], returning: bool = True, **_: Any):
        out: list[dict[str, Any]] = []
        now = datetime.now(timezone.utc).isoformat()
        for row in self._table(table):
            if self._matches(row, filters):
                row.update(payload)
                row["updated_at"] = now
                out.append(dict(row))
        return out if returning else []

    async def delete(self, table: str, filters, returning: bool = True, **_: Any):
        rows = self._table(table)
        kept = []
        removed = []
        for row in rows:
            if self._matches(row, filters):
                removed.append(dict(row))
            else:
                kept.append(row)
        rows[:] = kept
        return removed if returning else []


def _make_client(fake_db: FakeOAuthSupabase, settings) -> TestClient:
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_supabase_client] = lambda: fake_db
    return TestClient(app)


def test_crypto_roundtrip_and_rejects_invalid_key() -> None:
    from app.core.crypto import CryptoError, decrypt_secret, encrypt_secret

    token = encrypt_secret("ya29.secret-refresh-token", key=TEST_FERNET_KEY)
    assert token != "ya29.secret-refresh-token"
    assert decrypt_secret(token, key=TEST_FERNET_KEY) == "ya29.secret-refresh-token"

    with pytest.raises(CryptoError):
        encrypt_secret("secret", key="")
    with pytest.raises(CryptoError):
        decrypt_secret(token, key=Fernet.generate_key().decode("ascii"))


def test_migration_010_locks_down_tokens_from_clients() -> None:
    sql_path = Path(__file__).resolve().parents[2] / "supabase" / "migrations" / "010_phase12_google_calendar_oauth.sql"
    sql = sql_path.read_text(encoding="utf-8").lower()
    assert "create table if not exists public.calendar_connections" in sql
    assert "create table if not exists public.calendar_oauth_states" in sql
    assert "encrypted_refresh_token" in sql
    assert "alter table public.calendar_connections enable row level security" in sql
    assert "alter table public.calendar_oauth_states enable row level security" in sql
    assert "revoke all on table public.calendar_connections from anon, authenticated" in sql
    assert "revoke all on table public.calendar_oauth_states from anon, authenticated" in sql
    assert "for select to authenticated" not in sql


def test_connect_requires_settings_write_permission() -> None:
    user_id = str(uuid4())
    org_id = str(uuid4())
    fake_db = FakeOAuthSupabase(user_id=user_id, org_id=org_id, role="recruiter")
    client = _make_client(fake_db, _oauth_settings())
    jwt_token = mint_jwt(sub=user_id, email="recruiter@example.com")

    res = client.post(
        "/api/v1/integrations/google-calendar/connect",
        headers={"Authorization": f"Bearer {jwt_token}"},
    )
    assert res.status_code == 403

    status_res = client.get(
        "/api/v1/integrations/google-calendar/status",
        headers={"Authorization": f"Bearer {jwt_token}"},
    )
    assert status_res.status_code == 200
    body = status_res.json()
    assert body["connected"] is False
    assert body["can_manage"] is False
    assert body["configured"] is True


def test_connect_callback_status_disconnect_full_flow(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.services import google_calendar_oauth as oauth_mod

    user_id = str(uuid4())
    org_id = str(uuid4())
    fake_db = FakeOAuthSupabase(user_id=user_id, org_id=org_id, role="owner")
    settings = _oauth_settings()
    client = _make_client(fake_db, settings)
    jwt_token = mint_jwt(sub=user_id, email="owner@example.com")

    revoked_tokens: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url == httpx.URL("https://oauth2.googleapis.com/token"):
            return httpx.Response(
                200,
                json={
                    "access_token": "ya29.fresh-access-token",
                    "refresh_token": "1//fresh-refresh-token",
                    "expires_in": 3600,
                    "scope": "https://www.googleapis.com/auth/calendar.events openid email",
                },
            )
        if request.url == httpx.URL("https://openidconnect.googleapis.com/v1/userinfo"):
            return httpx.Response(200, json={"email": "recruiter-cal@acme.com"})
        if request.url == httpx.URL("https://oauth2.googleapis.com/revoke"):
            revoked_tokens.append(request.content.decode("utf-8"))
            return httpx.Response(200, json={})
        return httpx.Response(404)

    monkeypatch.setattr(oauth_mod, "_DEFAULT_TRANSPORT", httpx.MockTransport(handler))

    # 1. Start OAuth connect
    connect_res = client.post(
        "/api/v1/integrations/google-calendar/connect",
        headers={"Authorization": f"Bearer {jwt_token}"},
    )
    assert connect_res.status_code == 200
    auth_url = connect_res.json()["authorization_url"]
    parsed = urlparse(auth_url)
    params = parse_qs(parsed.query)
    assert parsed.netloc == "accounts.google.com"
    assert params["access_type"] == ["offline"]
    assert params["prompt"] == ["consent"]
    raw_state = params["state"][0]
    assert len(fake_db.calendar_oauth_states) == 1
    assert fake_db.calendar_oauth_states[0]["state_hash"] == hashlib.sha256(raw_state.encode()).hexdigest()

    # 2. Callback exchanges code, encrypts tokens at rest, deletes state
    cb_res = client.get(
        f"/api/v1/integrations/google-calendar/callback?code=auth-code-123&state={raw_state}",
        follow_redirects=False,
    )
    assert cb_res.status_code == 302
    assert "calendar=connected" in cb_res.headers["location"]
    assert len(fake_db.calendar_oauth_states) == 0
    assert len(fake_db.calendar_connections) == 1
    stored = fake_db.calendar_connections[0]
    assert "ya29.fresh-access-token" not in stored["encrypted_access_token"]
    assert "1//fresh-refresh-token" not in stored["encrypted_refresh_token"]
    assert stored["calendar_email"] == "recruiter-cal@acme.com"

    # 3. Replay of same state fails safely
    replay_res = client.get(
        f"/api/v1/integrations/google-calendar/callback?code=auth-code-123&state={raw_state}",
        follow_redirects=False,
    )
    assert replay_res.status_code == 302
    assert "calendar=error" in replay_res.headers["location"]
    assert "invalid_state" in replay_res.headers["location"]

    # 4. Status never exposes tokens
    status_res = client.get(
        "/api/v1/integrations/google-calendar/status",
        headers={"Authorization": f"Bearer {jwt_token}"},
    )
    assert status_res.status_code == 200
    status_text = status_res.text
    assert "ya29.fresh-access-token" not in status_text
    assert "1//fresh-refresh-token" not in status_text
    assert status_res.json()["connected"] is True
    assert status_res.json()["calendar_email"] == "recruiter-cal@acme.com"
    assert status_res.json()["fallback_mode"] == "oauth"

    # 5. Disconnect revokes token and removes row
    disc_res = client.delete(
        "/api/v1/integrations/google-calendar",
        headers={"Authorization": f"Bearer {jwt_token}"},
    )
    assert disc_res.status_code == 200
    assert len(fake_db.calendar_connections) == 0
    assert len(revoked_tokens) == 1
    assert any(log.get("action") == "calendar.oauth_connected" for log in fake_db.audit_logs)
    assert any(log.get("action") == "calendar.oauth_disconnected" for log in fake_db.audit_logs)


@pytest.mark.asyncio
async def test_org_adapter_auto_refreshes_expired_token_and_flags_revoked() -> None:
    from app.core.crypto import encrypt_secret
    from app.services.google_calendar_oauth import GoogleCalendarOAuthService
    from app.tools.adapters import ProviderError

    org_id = UUID(str(uuid4()))
    user_id = str(uuid4())
    fake_db = FakeOAuthSupabase(user_id=user_id, org_id=str(org_id), role="owner")
    settings = _oauth_settings()
    fake_db.calendar_connections.append(
        {
            "id": str(uuid4()),
            "organization_id": str(org_id),
            "provider": "google_calendar",
            "connected_by": user_id,
            "calendar_id": "primary",
            "calendar_email": "cal@acme.com",
            "encrypted_access_token": encrypt_secret("ya29.expired", key=TEST_FERNET_KEY),
            "encrypted_refresh_token": encrypt_secret("1//valid-refresh", key=TEST_FERNET_KEY),
            "token_expires_at": (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat(),
            "scopes": ["https://www.googleapis.com/auth/calendar.events"],
            "status": "active",
        }
    )

    def refresh_ok(request: httpx.Request) -> httpx.Response:
        assert request.url == httpx.URL("https://oauth2.googleapis.com/token")
        return httpx.Response(
            200,
            json={"access_token": "ya29.renewed", "expires_in": 3600},
        )

    service = GoogleCalendarOAuthService(
        supabase=fake_db,  # type: ignore[arg-type]
        settings=settings,
        transport=httpx.MockTransport(refresh_ok),
    )
    adapter = await service.get_adapter_for_org(org_id)
    assert adapter.is_mock is False
    assert adapter.provider == "google_calendar"
    assert adapter._access_token == "ya29.renewed"  # type: ignore[attr-defined]

    # Now simulate revoked refresh token
    fake_db.calendar_connections[0]["token_expires_at"] = (
        datetime.now(timezone.utc) - timedelta(minutes=5)
    ).isoformat()

    def refresh_revoked(_: httpx.Request) -> httpx.Response:
        return httpx.Response(400, json={"error": "invalid_grant"})

    service_revoked = GoogleCalendarOAuthService(
        supabase=fake_db,  # type: ignore[arg-type]
        settings=settings,
        transport=httpx.MockTransport(refresh_revoked),
    )
    with pytest.raises(ProviderError) as exc_info:
        await service_revoked.get_adapter_for_org(org_id)
    assert exc_info.value.code == "calendar_reconnect_required"
    assert fake_db.calendar_connections[0]["status"] == "error"


def test_callback_rejects_expired_state() -> None:
    user_id = str(uuid4())
    org_id = str(uuid4())
    fake_db = FakeOAuthSupabase(user_id=user_id, org_id=org_id, role="owner")
    raw_state = "expired-state-value"
    fake_db.calendar_oauth_states.append(
        {
            "state_hash": hashlib.sha256(raw_state.encode()).hexdigest(),
            "organization_id": org_id,
            "user_id": user_id,
            "expires_at": (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat(),
        }
    )
    client = _make_client(fake_db, _oauth_settings())
    res = client.get(
        f"/api/v1/integrations/google-calendar/callback?code=abc&state={raw_state}",
        follow_redirects=False,
    )
    assert res.status_code == 302
    assert "calendar=error" in res.headers["location"]
    assert "invalid_state" in res.headers["location"]
