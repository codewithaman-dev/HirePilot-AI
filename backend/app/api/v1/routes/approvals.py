"""Organization-scoped Human-in-the-Loop approval queue endpoints."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from app.core.audit import AuditService, get_audit_service
from app.core.permissions import Permission, require_permission
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient, get_supabase_client
from app.schemas.approvals import (
    ApprovalCreateRequest,
    ApprovalDecisionRequest,
    ApprovalDetailResponse,
    ApprovalListResponse,
    ApprovalRequestItem,
    ApprovalStatusLiteral,
)
from app.services.approval_service import ApprovalService

router = APIRouter(prefix="/approvals", tags=["Approvals"])


def get_approval_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
    audit: AuditService = Depends(get_audit_service),
) -> ApprovalService:
    return ApprovalService(supabase=supabase, audit=audit)


@router.get("", response_model=ApprovalListResponse, summary="List approval requests")
async def list_approvals(
    status_filter: ApprovalStatusLiteral | None = Query(default=None, alias="status"),
    action_type: str | None = Query(default=None, max_length=64),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: CurrentUser = Depends(require_permission(Permission.APPROVALS_READ)),
    service: ApprovalService = Depends(get_approval_service),
) -> ApprovalListResponse:
    return await service.list_approvals(
        current_user,
        status_filter=status_filter,
        action_type=action_type,
        page=page,
        page_size=page_size,
    )


@router.get("/{approval_id}", response_model=ApprovalDetailResponse, summary="Get approval request with audit history")
async def get_approval(
    approval_id: UUID,
    current_user: CurrentUser = Depends(require_permission(Permission.APPROVALS_READ)),
    service: ApprovalService = Depends(get_approval_service),
) -> ApprovalDetailResponse:
    return await service.get_approval(current_user, approval_id)


@router.post(
    "",
    response_model=ApprovalRequestItem,
    status_code=status.HTTP_201_CREATED,
    summary="Create a pending approval request",
)
async def create_approval(
    payload: ApprovalCreateRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.APPROVALS_WRITE)),
    service: ApprovalService = Depends(get_approval_service),
) -> ApprovalRequestItem:
    return await service.create_approval(current_user, payload)


@router.post(
    "/{approval_id}/decision",
    response_model=ApprovalRequestItem,
    summary="Approve or reject a pending approval request",
)
async def decide_approval(
    approval_id: UUID,
    payload: ApprovalDecisionRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.APPROVALS_REVIEW)),
    service: ApprovalService = Depends(get_approval_service),
) -> ApprovalRequestItem:
    return await service.decide_approval(current_user, approval_id, payload)


@router.post(
    "/{approval_id}/cancel",
    response_model=ApprovalRequestItem,
    summary="Cancel a pending approval request",
)
async def cancel_approval(
    approval_id: UUID,
    current_user: CurrentUser = Depends(require_permission(Permission.APPROVALS_WRITE)),
    service: ApprovalService = Depends(get_approval_service),
) -> ApprovalRequestItem:
    return await service.cancel_approval(current_user, approval_id)
