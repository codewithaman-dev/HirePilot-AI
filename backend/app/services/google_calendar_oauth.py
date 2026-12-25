"""Secure per-organization Google Calendar OAuth 2.0 flow and token auto-refresh."""

from __future__ import annotations

import hashlib
import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlencode
from uuid import UUID

import httpx
from fastapi import HTTPException, status

from app.core.audit import AuditService
from app.core.config import Settings, get_settings
from app.core.crypto import CryptoError, decrypt_secret, encrypt_secret
from app.core.permissions import Action, Resource, has_permission
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient, SupabaseError
from app.models.entities import TableName
from app.schemas.integrations import (
    GoogleCalendarConnectResponse,
    GoogleCalendarDisconnectResponse,
    GoogleCalendarStatusResponse,
)
from app.tools.adapters import (
    CalendarAdapter,
    GoogleCalendarAdapter,
    ProviderError,
    get_calendar_adapter,
)

logger = logging.getLogger(__name__)

_GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
_GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
_GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
_GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke"

_LEAST_PRIVILEGE_SCOPES = (
    "https://www.googleapis.com/auth/calendar.events",
    "openid",
    "email",
)
_STATE_TTL_SECONDS = 600
_REFRESH_LEEWAY_SECONDS = 60
_PROVIDER = "google_calendar"

# Overridable in tests via monkeypatch.
_DEFAULT_TRANSPORT: httpx.AsyncBaseTransport | None = None


def _hash_state(raw_state: str) -> str:
    return hashlib.sha256(raw_state.encode("utf-8")).hexdigest()


def _parse_iso(value: Any) -> datetime | None:
    if not value:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _safe_redirect_url(settings: Settings, params: dict[str, str]) -> str:
    base = (settings.frontend_app_url or "http://localhost:3000").rstrip("/")
    query = urlencode(params)
    return f"{base}/settings?{query}"


class GoogleCalendarOAuthService:
    """Manages CSRF-safe OAuth connect, Fernet-encrypted token storage, refresh, and disconnect."""

    def __init__(
        self,
        *,
        supabase: SupabaseClient,
        settings: Settings | None = None,
        audit: AuditService | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.supabase = supabase
        self.settings = settings or get_settings()
        self.audit = audit or AuditService(supabase=supabase)
        self._transport = transport if transport is not None else _DEFAULT_TRANSPORT

    def _require_oauth_configured(self) -> None:
        if not self.settings.is_google_oauth_configured:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Google Calendar OAuth is not configured on the server. "
                    "Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_OAUTH_REDIRECT_URI, and TOKEN_ENCRYPTION_KEY."
                ),
            )

    def _has_env_token_fallback(self) -> bool:
        try:
            adapter = get_calendar_adapter(settings=self.settings)
            return not bool(getattr(adapter, "is_mock", True))
        except Exception:
            return False

    async def _get_connection_row(self, org_id: UUID) -> dict[str, Any] | None:
        try:
            rows = await self.supabase.select(
                TableName.CALENDAR_CONNECTIONS.value,
                select=(
                    "id,organization_id,provider,connected_by,calendar_id,calendar_email,"
                    "encrypted_access_token,encrypted_refresh_token,token_expires_at,scopes,"
                    "status,last_error,created_at,updated_at"
                ),
                filters={"organization_id": f"eq.{org_id}", "provider": f"eq.{_PROVIDER}"},
                limit=1,
                use_service_role=True,
            )
            return rows[0] if rows else None
        except SupabaseError as exc:
            if getattr(exc, "status_code", None) in {400, 404} or "calendar_connections" in str(exc).lower():
                logger.info("calendar_connections table unavailable yet; falling back to env/mock calendar")
                return None
            raise

    async def get_status(self, current_user: CurrentUser) -> GoogleCalendarStatusResponse:
        org_id = current_user.organization_id
        can_manage = has_permission(current_user.role, Resource.SETTINGS.value, Action.WRITE.value)
        configured = self.settings.is_google_oauth_configured
        row = await self._get_connection_row(org_id) if org_id else None

        if row is not None:
            row_status = str(row.get("status") or "error")
            if row_status not in {"active", "error", "revoked"}:
                row_status = "error"
            is_connected = row_status == "active"
            fallback_mode = "oauth" if is_connected else ("env_token" if self._has_env_token_fallback() else "mock")
            return GoogleCalendarStatusResponse(
                configured=configured,
                connected=is_connected,
                status=row_status,  # type: ignore[arg-type]
                fallback_mode=fallback_mode,  # type: ignore[arg-type]
                calendar_email=row.get("calendar_email"),
                calendar_id=row.get("calendar_id") or "primary",
                scopes=list(row.get("scopes") or []),
                token_expires_at=_parse_iso(row.get("token_expires_at")),
                connected_at=_parse_iso(row.get("created_at")),
                updated_at=_parse_iso(row.get("updated_at")),
                last_error=row.get("last_error"),
                can_manage=can_manage,
            )

        return GoogleCalendarStatusResponse(
            configured=configured,
            connected=False,
            status="disconnected",
            fallback_mode="env_token" if self._has_env_token_fallback() else "mock",
            can_manage=can_manage,
        )

    async def create_authorization_url(self, current_user: CurrentUser) -> GoogleCalendarConnectResponse:
        self._require_oauth_configured()
        if not current_user.organization_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Active organization is required to connect Google Calendar.",
            )

        raw_state = secrets.token_urlsafe(32)
        state_hash = _hash_state(raw_state)
        expires_at = datetime.now(timezone.utc) + timedelta(seconds=_STATE_TTL_SECONDS)

        await self.supabase.insert(
            TableName.CALENDAR_OAUTH_STATES.value,
            {
                "state_hash": state_hash,
                "organization_id": str(current_user.organization_id),
                "user_id": str(current_user.user_id),
                "expires_at": expires_at.isoformat(),
            },
            returning=False,
            use_service_role=True,
        )

        params = {
            "client_id": self.settings.google_client_id.strip(),
            "redirect_uri": self.settings.google_oauth_redirect_uri.strip(),
            "response_type": "code",
            "scope": " ".join(_LEAST_PRIVILEGE_SCOPES),
            "access_type": "offline",
            "prompt": "consent",
            "include_granted_scopes": "false",
            "state": raw_state,
        }
        return GoogleCalendarConnectResponse(
            authorization_url=f"{_GOOGLE_AUTH_URL}?{urlencode(params)}",
            expires_in_seconds=_STATE_TTL_SECONDS,
        )

    async def handle_callback(
        self,
        *,
        code: str | None,
        state: str | None,
        error: str | None,
    ) -> str:
        """Consume single-use OAuth state, exchange authorization code, and return safe redirect URL."""
        if not state:
            return _safe_redirect_url(self.settings, {"tab": "integrations", "calendar": "error", "reason": "invalid_state"})

        state_hash = _hash_state(state)
        consumed = await self.supabase.delete(
            TableName.CALENDAR_OAUTH_STATES.value,
            {"state_hash": f"eq.{state_hash}"},
            returning=True,
            use_service_role=True,
        )
        if not consumed:
            return _safe_redirect_url(self.settings, {"tab": "integrations", "calendar": "error", "reason": "invalid_state"})

        state_row = consumed[0]
        expires_at = _parse_iso(state_row.get("expires_at"))
        if expires_at is None or expires_at <= datetime.now(timezone.utc):
            return _safe_redirect_url(self.settings, {"tab": "integrations", "calendar": "error", "reason": "invalid_state"})

        if error:
            reason = "access_denied" if error == "access_denied" else "oauth_error"
            return _safe_redirect_url(self.settings, {"tab": "integrations", "calendar": "error", "reason": reason})

        if not code or not self.settings.is_google_oauth_configured:
            return _safe_redirect_url(self.settings, {"tab": "integrations", "calendar": "error", "reason": "missing_code"})

        org_id = UUID(str(state_row["organization_id"]))
        user_id = UUID(str(state_row["user_id"]))

        try:
            async with httpx.AsyncClient(timeout=10.0, transport=self._transport) as client:
                token_resp = await client.post(
                    _GOOGLE_TOKEN_URL,
                    data={
                        "client_id": self.settings.google_client_id.strip(),
                        "client_secret": self.settings.google_client_secret.strip(),
                        "code": code.strip(),
                        "grant_type": "authorization_code",
                        "redirect_uri": self.settings.google_oauth_redirect_uri.strip(),
                    },
                )
            if token_resp.status_code >= 400:
                logger.warning("Google OAuth token exchange failed with status %s", token_resp.status_code)
                return _safe_redirect_url(self.settings, {"tab": "integrations", "calendar": "error", "reason": "token_exchange_failed"})

            token_data = token_resp.json()
            access_token = str(token_data.get("access_token") or "").strip()
            refresh_token = str(token_data.get("refresh_token") or "").strip()
            if not access_token:
                return _safe_redirect_url(self.settings, {"tab": "integrations", "calendar": "error", "reason": "token_exchange_failed"})

            existing = await self._get_connection_row(org_id)
            if not refresh_token and existing and existing.get("encrypted_refresh_token"):
                encrypted_refresh = str(existing["encrypted_refresh_token"])
            elif refresh_token:
                encrypted_refresh = encrypt_secret(refresh_token, key=self.settings.token_encryption_key)
            else:
                return _safe_redirect_url(self.settings, {"tab": "integrations", "calendar": "error", "reason": "missing_refresh_token"})

            encrypted_access = encrypt_secret(access_token, key=self.settings.token_encryption_key)
            expires_in = int(token_data.get("expires_in") or 3600)
            token_expires_at = datetime.now(timezone.utc) + timedelta(seconds=max(60, expires_in))
            raw_scope = str(token_data.get("scope") or "")
            scopes = [s for s in raw_scope.split() if s] or list(_LEAST_PRIVILEGE_SCOPES)

            calendar_email: str | None = None
            try:
                async with httpx.AsyncClient(timeout=5.0, transport=self._transport) as client:
                    ui_resp = await client.get(
                        _GOOGLE_USERINFO_URL,
                        headers={"Authorization": f"Bearer {access_token}"},
                    )
                if ui_resp.status_code == 200:
                    email_val = ui_resp.json().get("email")
                    calendar_email = str(email_val).strip().lower() if email_val else None
            except Exception:
                calendar_email = None

            await self.supabase.upsert(
                TableName.CALENDAR_CONNECTIONS.value,
                {
                    "organization_id": str(org_id),
                    "provider": _PROVIDER,
                    "connected_by": str(user_id),
                    "calendar_id": "primary",
                    "calendar_email": calendar_email,
                    "encrypted_access_token": encrypted_access,
                    "encrypted_refresh_token": encrypted_refresh,
                    "token_expires_at": token_expires_at.isoformat(),
                    "scopes": scopes,
                    "status": "active",
                    "last_error": None,
                },
                on_conflict="organization_id,provider",
                returning=False,
                use_service_role=True,
            )

            await self.audit.record(
                organization_id=org_id,
                actor_id=user_id,
                actor_type="user",
                action="calendar.oauth_connected",
                entity_type="integration",
                entity_id=None,
                details={"provider": _PROVIDER, "has_email": bool(calendar_email)},
            )
            return _safe_redirect_url(self.settings, {"tab": "integrations", "calendar": "connected"})
        except CryptoError:
            logger.error("Google OAuth encryption failed due to invalid TOKEN_ENCRYPTION_KEY")
            return _safe_redirect_url(self.settings, {"tab": "integrations", "calendar": "error", "reason": "server_config"})
        except Exception as exc:
            logger.warning("Google OAuth callback failed (%s)", type(exc).__name__)
            return _safe_redirect_url(self.settings, {"tab": "integrations", "calendar": "error", "reason": "oauth_error"})

    async def disconnect(self, current_user: CurrentUser) -> GoogleCalendarDisconnectResponse:
        org_id = current_user.organization_id
        if not org_id:
            return GoogleCalendarDisconnectResponse(disconnected=False, message="No active organization.")
        row = await self._get_connection_row(org_id)
        if row is None:
            return GoogleCalendarDisconnectResponse(disconnected=True, message="Google Calendar is already disconnected.")

        # Best-effort revoke at Google (never block local deletion on remote error)
        if self.settings.token_encryption_key.strip():
            token_to_revoke: str | None = None
            try:
                token_to_revoke = decrypt_secret(
                    str(row.get("encrypted_refresh_token") or ""),
                    key=self.settings.token_encryption_key,
                )
            except CryptoError:
                token_to_revoke = None
            if token_to_revoke:
                try:
                    async with httpx.AsyncClient(timeout=5.0, transport=self._transport) as client:
                        await client.post(_GOOGLE_REVOKE_URL, data={"token": token_to_revoke})
                except Exception:
                    pass

        await self.supabase.delete(
            TableName.CALENDAR_CONNECTIONS.value,
            {"organization_id": f"eq.{org_id}", "provider": f"eq.{_PROVIDER}"},
            returning=False,
            use_service_role=True,
        )
        await self.audit.record(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type="user",
            action="calendar.oauth_disconnected",
            entity_type="integration",
            entity_id=None,
            details={"provider": _PROVIDER},
        )
        return GoogleCalendarDisconnectResponse(
            disconnected=True,
            message="Google Calendar disconnected and token revocation requested.",
        )

    async def _mark_connection_error(self, org_id: UUID, message: str) -> None:
        try:
            await self.supabase.update(
                TableName.CALENDAR_CONNECTIONS.value,
                {"organization_id": f"eq.{org_id}", "provider": f"eq.{_PROVIDER}"},
                {"status": "error", "last_error": message[:300]},
                returning=False,
                use_service_role=True,
            )
        except Exception:
            pass

    async def get_adapter_for_org(self, org_id: UUID | None) -> CalendarAdapter | GoogleCalendarAdapter:
        """Resolve org-scoped OAuth calendar adapter with auto-refresh, else env/demo fallback."""
        if not self.settings.calendar_provider_enabled or org_id is None:
            return get_calendar_adapter(settings=self.settings, transport=self._transport)

        row = await self._get_connection_row(org_id)
        if row is None or str(row.get("status") or "") != "active":
            return get_calendar_adapter(settings=self.settings, transport=self._transport)

        if not self.settings.token_encryption_key.strip():
            raise ProviderError(
                "Server token encryption key is missing; cannot read Google Calendar connection.",
                provider=_PROVIDER,
                code="calendar_reconnect_required",
                retryable=False,
            )

        try:
            access_token = decrypt_secret(
                str(row.get("encrypted_access_token") or ""),
                key=self.settings.token_encryption_key,
            )
            refresh_token = decrypt_secret(
                str(row.get("encrypted_refresh_token") or ""),
                key=self.settings.token_encryption_key,
            )
        except CryptoError as exc:
            await self._mark_connection_error(org_id, "Stored token could not be decrypted; please reconnect.")
            raise ProviderError(
                "Google Calendar connection must be re-authorized.",
                provider=_PROVIDER,
                code="calendar_reconnect_required",
                retryable=False,
            ) from exc

        expires_at = _parse_iso(row.get("token_expires_at"))
        needs_refresh = (
            expires_at is None
            or expires_at <= datetime.now(timezone.utc) + timedelta(seconds=_REFRESH_LEEWAY_SECONDS)
        )
        if needs_refresh:
            if not self.settings.google_client_id.strip() or not self.settings.google_client_secret.strip():
                raise ProviderError(
                    "Google OAuth client credentials missing; cannot refresh access token.",
                    provider=_PROVIDER,
                    code="calendar_reconnect_required",
                    retryable=False,
                )
            try:
                async with httpx.AsyncClient(timeout=10.0, transport=self._transport) as client:
                    resp = await client.post(
                        _GOOGLE_TOKEN_URL,
                        data={
                            "client_id": self.settings.google_client_id.strip(),
                            "client_secret": self.settings.google_client_secret.strip(),
                            "refresh_token": refresh_token,
                            "grant_type": "refresh_token",
                        },
                    )
            except (httpx.TimeoutException, httpx.NetworkError, httpx.ConnectError) as exc:
                raise ProviderError(
                    f"Google Calendar token refresh failed ({type(exc).__name__}).",
                    provider=_PROVIDER,
                    code="calendar_refresh_transient",
                    retryable=True,
                ) from exc

            if resp.status_code >= 400:
                await self._mark_connection_error(
                    org_id,
                    "Token expired or revoked; please reconnect Google Calendar.",
                )
                raise ProviderError(
                    "Google Calendar access expired or was revoked. Please reconnect in Settings.",
                    provider=_PROVIDER,
                    code="calendar_reconnect_required",
                    retryable=False,
                )

            data = resp.json()
            new_access = str(data.get("access_token") or "").strip()
            if not new_access:
                raise ProviderError(
                    "Google token refresh returned an empty access token.",
                    provider=_PROVIDER,
                    code="calendar_reconnect_required",
                    retryable=False,
                )
            access_token = new_access
            expires_in = int(data.get("expires_in") or 3600)
            new_expires_at = datetime.now(timezone.utc) + timedelta(seconds=max(60, expires_in))
            update_payload: dict[str, Any] = {
                "encrypted_access_token": encrypt_secret(access_token, key=self.settings.token_encryption_key),
                "token_expires_at": new_expires_at.isoformat(),
                "status": "active",
                "last_error": None,
            }
            rotated_refresh = str(data.get("refresh_token") or "").strip()
            if rotated_refresh:
                update_payload["encrypted_refresh_token"] = encrypt_secret(
                    rotated_refresh,
                    key=self.settings.token_encryption_key,
                )
            await self.supabase.update(
                TableName.CALENDAR_CONNECTIONS.value,
                {"organization_id": f"eq.{org_id}", "provider": f"eq.{_PROVIDER}"},
                update_payload,
                returning=False,
                use_service_role=True,
            )

        return GoogleCalendarAdapter(
            access_token=access_token,
            calendar_id=str(row.get("calendar_id") or "primary"),
            transport=self._transport,
        )


async def resolve_calendar_adapter_for_org(
    supabase: SupabaseClient,
    org_id: UUID | None,
    *,
    settings: Settings | None = None,
) -> CalendarAdapter | GoogleCalendarAdapter:
    """Convenience helper for services and tools to resolve org-scoped OAuth adapter."""
    service = GoogleCalendarOAuthService(supabase=supabase, settings=settings)
    return await service.get_adapter_for_org(org_id)
