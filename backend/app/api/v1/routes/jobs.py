"""Organization-scoped job requisition CRUD and AI JD analysis routes."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from app.core.audit import AuditService, get_audit_service
from app.core.config import Settings, get_settings
from app.core.permissions import Permission, require_permission
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient, get_supabase_client
from app.schemas.jobs import (
    AnalyzedJobRequirements,
    JobAnalyzeRequest,
    JobCreateRequest,
    JobDeleteResponse,
    JobDetailResponse,
    JobListResponse,
    JobUpdateRequest,
)
from app.services.job_service import JobService

router = APIRouter(prefix="/jobs", tags=["Jobs"])


def get_job_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
    audit: AuditService = Depends(get_audit_service),
    settings: Settings = Depends(get_settings),
) -> JobService:
    return JobService(supabase=supabase, audit=audit, settings=settings)


@router.get(
    "",
    response_model=JobListResponse,
    summary="List organization jobs with search, filters, sorting, and pagination",
)
async def list_jobs(
    search: str | None = Query(default=None, max_length=200),
    status_filter: str | None = Query(default=None, alias="status", max_length=40),
    employment_type: str | None = Query(default=None, max_length=80),
    department: str | None = Query(default=None, max_length=120),
    sort_by: Literal["created_at", "updated_at", "title", "minimum_experience"] = Query(
        default="created_at"
    ),
    sort_order: Literal["asc", "desc"] = Query(default="desc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: CurrentUser = Depends(require_permission(Permission.JOBS_READ)),
    service: JobService = Depends(get_job_service),
) -> JobListResponse:
    """List jobs within the active organization."""
    return await service.list_jobs(
        current_user,
        search=search,
        status_filter=status_filter,
        employment_type=employment_type,
        department=department,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@router.post(
    "",
    response_model=JobDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new job requisition",
)
async def create_job(
    payload: JobCreateRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.JOBS_WRITE)),
    service: JobService = Depends(get_job_service),
) -> JobDetailResponse:
    """Create a job requisition in the active organization and log audit trail."""
    return await service.create_job(current_user, payload)


@router.post(
    "/analyze",
    response_model=AnalyzedJobRequirements,
    summary="Analyze a raw job description using Gemini",
)
async def analyze_job_description(
    payload: JobAnalyzeRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.JOBS_WRITE)),
    service: JobService = Depends(get_job_service),
) -> AnalyzedJobRequirements:
    """Extract structured mandatory/preferred requirements from a job description."""
    return await service.analyze_job_description(current_user, payload)


@router.get(
    "/{job_id}",
    response_model=JobDetailResponse,
    summary="Get job requisition detail with match count",
)
async def get_job(
    job_id: UUID,
    current_user: CurrentUser = Depends(require_permission(Permission.JOBS_READ)),
    service: JobService = Depends(get_job_service),
) -> JobDetailResponse:
    """Return full job requisition detail scoped to the active organization."""
    return await service.get_job(current_user, job_id)


@router.patch(
    "/{job_id}",
    response_model=JobDetailResponse,
    summary="Update job fields, status, or scoring weights",
)
async def update_job(
    job_id: UUID,
    payload: JobUpdateRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.JOBS_WRITE)),
    service: JobService = Depends(get_job_service),
) -> JobDetailResponse:
    """Update job fields within the active organization and log audit trail."""
    return await service.update_job(current_user, job_id, payload)


@router.post(
    "/{job_id}/archive",
    response_model=JobDetailResponse,
    summary="Archive a job requisition",
)
async def archive_job(
    job_id: UUID,
    current_user: CurrentUser = Depends(require_permission(Permission.JOBS_WRITE)),
    service: JobService = Depends(get_job_service),
) -> JobDetailResponse:
    """Set a job requisition status to 'archived' and log audit trail."""
    return await service.archive_job(current_user, job_id)


@router.delete(
    "/{job_id}",
    response_model=JobDeleteResponse,
    summary="Delete a job requisition (owner/admin only)",
)
async def delete_job(
    job_id: UUID,
    current_user: CurrentUser = Depends(require_permission(Permission.JOBS_DELETE)),
    service: JobService = Depends(get_job_service),
) -> JobDeleteResponse:
    """Delete a job requisition within the active organization and log audit trail."""
    return await service.delete_job(current_user, job_id)
