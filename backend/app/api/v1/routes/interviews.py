"""Organization-scoped interview management endpoints."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from app.core.audit import AuditService, get_audit_service
from app.core.permissions import Permission, require_permission
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient, get_supabase_client
from app.schemas.interviews import (
    InterviewConflictCheckRequest,
    InterviewConflictCheckResponse,
    InterviewCreateRequest,
    InterviewDeleteResponse,
    InterviewEventItem,
    InterviewListResponse,
    InterviewStatusLiteral,
    InterviewUpdateRequest,
)
from app.services.interview_service import InterviewService

router = APIRouter(prefix="/interviews", tags=["Interviews"])


def get_interview_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
    audit: AuditService = Depends(get_audit_service),
) -> InterviewService:
    return InterviewService(supabase=supabase, audit=audit)


@router.get("", response_model=InterviewListResponse, summary="List interviews")
async def list_interviews(
    status_filter: InterviewStatusLiteral | None = Query(default=None, alias="status"),
    candidate_id: UUID | None = Query(default=None),
    job_id: UUID | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: InterviewService = Depends(get_interview_service),
) -> InterviewListResponse:
    return await service.list_interviews(
        current_user,
        status_filter=status_filter,
        candidate_id=candidate_id,
        job_id=job_id,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/conflicts",
    response_model=InterviewConflictCheckResponse,
    summary="Check a proposed interview slot for overlaps",
)
async def check_interview_conflicts(
    payload: InterviewConflictCheckRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: InterviewService = Depends(get_interview_service),
) -> InterviewConflictCheckResponse:
    return await service.check_conflicts(current_user, payload)


@router.post(
    "",
    response_model=InterviewEventItem,
    status_code=status.HTTP_201_CREATED,
    summary="Schedule an interview",
)
async def create_interview(
    payload: InterviewCreateRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_WRITE)),
    service: InterviewService = Depends(get_interview_service),
) -> InterviewEventItem:
    return await service.create_interview(current_user, payload)


@router.patch(
    "/{interview_id}",
    response_model=InterviewEventItem,
    summary="Update or reschedule an interview",
)
async def update_interview(
    interview_id: UUID,
    payload: InterviewUpdateRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_WRITE)),
    service: InterviewService = Depends(get_interview_service),
) -> InterviewEventItem:
    return await service.update_interview(current_user, interview_id, payload)


@router.delete(
    "/{interview_id}",
    response_model=InterviewDeleteResponse,
    summary="Delete an interview event",
)
async def delete_interview(
    interview_id: UUID,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_DELETE)),
    service: InterviewService = Depends(get_interview_service),
) -> InterviewDeleteResponse:
    return await service.delete_interview(current_user, interview_id)
