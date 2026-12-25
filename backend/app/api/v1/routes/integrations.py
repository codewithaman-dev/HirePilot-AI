"""External integration OAuth routes (Google Calendar per-organization connect flow)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from fastapi.responses import RedirectResponse

from app.core.audit import AuditService, get_audit_service
from app.core.config import Settings, get_settings
from app.core.permissions import Permission, require_permission
from app.core.security import CurrentUser, get_current_user
from app.core.supabase import SupabaseClient, get_supabase_client
from app.schemas.integrations import (
    GoogleCalendarConnectResponse,
    GoogleCalendarDisconnectResponse,
    GoogleCalendarStatusResponse,
)
from app.services.google_calendar_oauth import GoogleCalendarOAuthService

router = APIRouter(prefix="/integrations", tags=["Integrations"])


def get_google_calendar_oauth_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
    settings: Settings = Depends(get_settings),
    audit: AuditService = Depends(get_audit_service),
) -> GoogleCalendarOAuthService:
    return GoogleCalendarOAuthService(supabase=supabase, settings=settings, audit=audit)


@router.get(
    "/google-calendar/status",
    response_model=GoogleCalendarStatusResponse,
    summary="Get organization Google Calendar OAuth connection status (no tokens returned)",
)
async def google_calendar_status(
    current_user: CurrentUser = Depends(get_current_user),
    service: GoogleCalendarOAuthService = Depends(get_google_calendar_oauth_service),
) -> GoogleCalendarStatusResponse:
    return await service.get_status(current_user)


@router.post(
    "/google-calendar/connect",
    response_model=GoogleCalendarConnectResponse,
    summary="Start CSRF-safe Google Calendar OAuth 2.0 flow (owner/admin only)",
)
async def google_calendar_connect(
    current_user: CurrentUser = Depends(require_permission(Permission.SETTINGS_WRITE)),
    service: GoogleCalendarOAuthService = Depends(get_google_calendar_oauth_service),
) -> GoogleCalendarConnectResponse:
    return await service.create_authorization_url(current_user)


@router.get(
    "/google-calendar/callback",
    include_in_schema=True,
    summary="Handle Google Calendar OAuth callback via single-use state hash",
)
async def google_calendar_callback(
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    service: GoogleCalendarOAuthService = Depends(get_google_calendar_oauth_service),
) -> RedirectResponse:
    redirect_url = await service.handle_callback(code=code, state=state, error=error)
    return RedirectResponse(url=redirect_url, status_code=302)


@router.delete(
    "/google-calendar",
    response_model=GoogleCalendarDisconnectResponse,
    summary="Disconnect and revoke organization Google Calendar OAuth connection (owner/admin only)",
)
async def google_calendar_disconnect(
    current_user: CurrentUser = Depends(require_permission(Permission.SETTINGS_WRITE)),
    service: GoogleCalendarOAuthService = Depends(get_google_calendar_oauth_service),
) -> GoogleCalendarDisconnectResponse:
    return await service.disconnect(current_user)
