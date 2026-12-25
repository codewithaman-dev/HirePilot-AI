"""Profile, organization, and team RBAC settings endpoints."""

from uuid import UUID

from fastapi import APIRouter, Depends

from app.core.audit import AuditService, get_audit_service
from app.core.permissions import Permission, require_permission
from app.core.security import CurrentUser, get_current_user
from app.core.supabase import SupabaseClient, get_supabase_client
from app.schemas.auth import OrganizationInfo
from app.schemas.settings import (
    OrganizationSettingsUpdateRequest,
    ProfileSettingsResponse,
    ProfileSettingsUpdateRequest,
    TeamListResponse,
    TeamMemberDeleteResponse,
    TeamMemberResponse,
    TeamMemberUpdateRequest,
)
from app.services.settings_service import SettingsService

router = APIRouter(prefix="/settings", tags=["Settings"])


def get_settings_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
    audit: AuditService = Depends(get_audit_service),
) -> SettingsService:
    return SettingsService(supabase=supabase, audit=audit)


@router.patch(
    "/profile",
    response_model=ProfileSettingsResponse,
    summary="Update authenticated user's profile details",
)
async def update_profile_settings(
    payload: ProfileSettingsUpdateRequest,
    current_user: CurrentUser = Depends(get_current_user),
    service: SettingsService = Depends(get_settings_service),
) -> ProfileSettingsResponse:
    """Update the signed-in user's full_name and role_in_organization."""
    return await service.update_profile(current_user, payload)


@router.patch(
    "/organization",
    response_model=OrganizationInfo,
    summary="Update organization metadata (owner or admin only)",
)
async def update_organization_settings(
    payload: OrganizationSettingsUpdateRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.SETTINGS_WRITE)),
    service: SettingsService = Depends(get_settings_service),
) -> OrganizationInfo:
    """Update active organization name, type, and team size."""
    return await service.update_organization(current_user, payload)


@router.get(
    "/team",
    response_model=TeamListResponse,
    summary="List active and invited members of the current organization",
)
async def list_team_members(
    current_user: CurrentUser = Depends(require_permission(Permission.TEAM_READ)),
    service: SettingsService = Depends(get_settings_service),
) -> TeamListResponse:
    """Return active and invited organization members with profile details."""
    return await service.list_team(current_user)


@router.patch(
    "/team/{member_id}",
    response_model=TeamMemberResponse,
    summary="Update a team member's role or status (owner or admin only)",
)
async def update_team_member(
    member_id: UUID,
    payload: TeamMemberUpdateRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.TEAM_WRITE)),
    service: SettingsService = Depends(get_settings_service),
) -> TeamMemberResponse:
    """Update a team member's role or status with owner and cross-org protections."""
    return await service.update_team_member(current_user, member_id, payload)


@router.delete(
    "/team/{member_id}",
    response_model=TeamMemberDeleteResponse,
    summary="Remove a team member from the organization (owner or admin only)",
)
async def delete_team_member(
    member_id: UUID,
    current_user: CurrentUser = Depends(require_permission(Permission.TEAM_DELETE)),
    service: SettingsService = Depends(get_settings_service),
) -> TeamMemberDeleteResponse:
    """Remove a team member with owner and cross-org protections."""
    return await service.delete_team_member(current_user, member_id)
