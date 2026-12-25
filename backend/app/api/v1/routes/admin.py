"""FastAPI routes for the Phase 11 platform Super Admin console (/api/v1/admin/*)."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.core.config import Settings, get_settings
from app.core.security import CurrentUser, require_super_admin
from app.core.supabase import SupabaseClient, get_supabase_client
from app.schemas.admin import (
    AccountStatusLiteral,
    AdminAgentLogListResponse,
    AdminAiMonitoringResponse,
    AdminAuditLogListResponse,
    AdminOrgDetailResponse,
    AdminOrgListResponse,
    AdminOrgStatusUpdateRequest,
    AdminOverviewResponse,
    AdminPlatformSettingsResponse,
    AdminPlatformSettingsUpdateRequest,
    AdminUserDetailResponse,
    AdminUserListResponse,
    AdminUserRoleUpdateRequest,
    AdminUserStatusUpdateRequest,
    AuditOutcomeLiteral,
    OrganizationStatusLiteral,
)
from app.services.admin_service import AdminService

router = APIRouter(
    prefix="/admin",
    tags=["Super Admin"],
    dependencies=[Depends(require_super_admin)],
)


def get_admin_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
    settings: Settings = Depends(get_settings),
) -> AdminService:
    return AdminService(supabase=supabase, settings=settings)


@router.get("/overview", response_model=AdminOverviewResponse, summary="Platform overview KPIs")
async def get_admin_overview(
    service: AdminService = Depends(get_admin_service),
) -> AdminOverviewResponse:
    return await service.get_overview()


@router.get("/users", response_model=AdminUserListResponse, summary="List platform users")
async def list_admin_users(
    search: str | None = Query(default=None, max_length=120),
    account_status: AccountStatusLiteral | None = Query(default=None),
    is_super_admin: bool | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    service: AdminService = Depends(get_admin_service),
) -> AdminUserListResponse:
    return await service.list_users(
        search=search,
        account_status=account_status,
        is_super_admin=is_super_admin,
        page=page,
        page_size=page_size,
    )


@router.get("/users/{user_id}", response_model=AdminUserDetailResponse, summary="Get platform user detail")
async def get_admin_user_detail(
    user_id: UUID,
    service: AdminService = Depends(get_admin_service),
) -> AdminUserDetailResponse:
    return await service.get_user_detail(user_id)


@router.patch(
    "/users/{user_id}/status",
    response_model=AdminUserDetailResponse,
    summary="Activate or suspend a platform user",
)
async def update_admin_user_status(
    user_id: UUID,
    payload: AdminUserStatusUpdateRequest,
    admin_user: CurrentUser = Depends(require_super_admin),
    service: AdminService = Depends(get_admin_service),
) -> AdminUserDetailResponse:
    return await service.update_user_status(admin_user, user_id, payload)


@router.patch(
    "/users/{user_id}/role",
    response_model=AdminUserDetailResponse,
    summary="Update a user's organization-level role",
)
async def update_admin_user_role(
    user_id: UUID,
    payload: AdminUserRoleUpdateRequest,
    admin_user: CurrentUser = Depends(require_super_admin),
    service: AdminService = Depends(get_admin_service),
) -> AdminUserDetailResponse:
    return await service.update_user_org_role(admin_user, user_id, payload)


@router.get("/organizations", response_model=AdminOrgListResponse, summary="List organizations")
async def list_admin_organizations(
    search: str | None = Query(default=None, max_length=120),
    status_filter: OrganizationStatusLiteral | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    service: AdminService = Depends(get_admin_service),
) -> AdminOrgListResponse:
    return await service.list_organizations(
        search=search,
        org_status=status_filter,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/organizations/{org_id}",
    response_model=AdminOrgDetailResponse,
    summary="Get organization detail with privacy-safe candidate/job summaries",
)
async def get_admin_organization_detail(
    org_id: UUID,
    service: AdminService = Depends(get_admin_service),
) -> AdminOrgDetailResponse:
    return await service.get_organization_detail(org_id)


@router.patch(
    "/organizations/{org_id}/status",
    response_model=AdminOrgDetailResponse,
    summary="Activate or suspend an organization",
)
async def update_admin_organization_status(
    org_id: UUID,
    payload: AdminOrgStatusUpdateRequest,
    admin_user: CurrentUser = Depends(require_super_admin),
    service: AdminService = Depends(get_admin_service),
) -> AdminOrgDetailResponse:
    return await service.update_organization_status(admin_user, org_id, payload)


@router.get("/ai-monitoring", response_model=AdminAiMonitoringResponse, summary="Platform AI monitoring")
async def get_admin_ai_monitoring(
    service: AdminService = Depends(get_admin_service),
) -> AdminAiMonitoringResponse:
    return await service.get_ai_monitoring()


@router.get("/agent-logs", response_model=AdminAgentLogListResponse, summary="Redacted platform agent logs")
async def list_admin_agent_logs(
    status_filter: str | None = Query(default=None, alias="status", max_length=32),
    workflow_name: str | None = Query(default=None, max_length=120),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    service: AdminService = Depends(get_admin_service),
) -> AdminAgentLogListResponse:
    return await service.list_agent_logs(
        status_filter=status_filter,
        workflow_name=workflow_name,
        page=page,
        page_size=page_size,
    )


@router.get("/audit-logs", response_model=AdminAuditLogListResponse, summary="Merged platform & org audit logs")
async def list_admin_audit_logs(
    scope: str | None = Query(default=None, max_length=24),
    action: str | None = Query(default=None, max_length=120),
    outcome: AuditOutcomeLiteral | None = Query(default=None),
    search: str | None = Query(default=None, max_length=120),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    service: AdminService = Depends(get_admin_service),
) -> AdminAuditLogListResponse:
    return await service.list_audit_logs(
        scope=scope,
        action=action,
        outcome=outcome,
        search=search,
        page=page,
        page_size=page_size,
    )


@router.get("/settings", response_model=AdminPlatformSettingsResponse, summary="Get non-secret platform settings")
async def get_admin_settings(
    service: AdminService = Depends(get_admin_service),
) -> AdminPlatformSettingsResponse:
    return await service.get_settings()


@router.patch("/settings", response_model=AdminPlatformSettingsResponse, summary="Update non-secret platform settings")
async def update_admin_settings(
    payload: AdminPlatformSettingsUpdateRequest,
    admin_user: CurrentUser = Depends(require_super_admin),
    service: AdminService = Depends(get_admin_service),
) -> AdminPlatformSettingsResponse:
    return await service.update_settings(admin_user, payload)
