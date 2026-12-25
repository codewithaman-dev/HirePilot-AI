"""Organization-scoped resume upload, listing, retry, signed URL, and deletion routes."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile

from app.core.audit import AuditService, get_audit_service
from app.core.config import Settings, get_settings
from app.core.permissions import Permission, require_permission
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient, get_supabase_client
from app.schemas.resumes import (
    ResumeDeleteResponse,
    ResumeListResponse,
    ResumeSignedUrlResponse,
    ResumeUploadItemResult,
    ResumeUploadResponse,
)
from app.services.resume_service import ResumeService

router = APIRouter(prefix="/resumes", tags=["Resumes"])


def get_resume_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
    audit: AuditService = Depends(get_audit_service),
    settings: Settings = Depends(get_settings),
) -> ResumeService:
    return ResumeService(supabase=supabase, audit=audit, settings=settings)


@router.get(
    "",
    response_model=ResumeListResponse,
    summary="List uploaded resumes in the active organization",
)
async def list_resumes(
    parse_status: Literal["pending", "processing", "parsed", "failed"] | None = Query(default=None),
    search: str | None = Query(default=None, max_length=200),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: ResumeService = Depends(get_resume_service),
) -> ResumeListResponse:
    """Return paginated resumes in the active organization filtered by parse_status and search."""
    return await service.list_resumes(
        current_user,
        parse_status=parse_status,
        search=search,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/upload",
    response_model=ResumeUploadResponse,
    summary="Upload and parse one or more PDF/DOCX resumes",
)
async def upload_resumes(
    files: list[UploadFile] = File(...),
    replace_duplicate: bool = Form(default=False),
    allow_duplicate: bool = Form(default=False),
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_WRITE)),
    service: ResumeService = Depends(get_resume_service),
) -> ResumeUploadResponse:
    """Upload PDF/DOCX resumes, check SHA-256 duplicates, store privately, extract text, and parse via Gemini."""
    return await service.upload_resumes(
        current_user,
        files,
        replace_duplicate=replace_duplicate,
        allow_duplicate=allow_duplicate,
    )


@router.post(
    "/{resume_id}/retry",
    response_model=ResumeUploadItemResult,
    summary="Retry extraction and Gemini parsing for an existing resume",
)
async def retry_resume(
    resume_id: UUID,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_WRITE)),
    service: ResumeService = Depends(get_resume_service),
) -> ResumeUploadItemResult:
    """Re-download resume from private storage and re-run extraction + Gemini parsing."""
    return await service.retry_resume(current_user, resume_id)


@router.get(
    "/{resume_id}/signed-url",
    response_model=ResumeSignedUrlResponse,
    summary="Get a short-lived signed URL for private resume preview or download",
)
async def get_resume_signed_url(
    resume_id: UUID,
    expires_in: int = Query(default=300, ge=60, le=3600),
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: ResumeService = Depends(get_resume_service),
) -> ResumeSignedUrlResponse:
    """Generate a short-lived signed storage URL enforcing active organization isolation."""
    return await service.get_signed_url(
        current_user,
        resume_id,
        expires_in=expires_in,
    )


@router.delete(
    "/{resume_id}",
    response_model=ResumeDeleteResponse,
    summary="Delete a resume from storage and database",
)
async def delete_resume(
    resume_id: UUID,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_DELETE)),
    service: ResumeService = Depends(get_resume_service),
) -> ResumeDeleteResponse:
    """Delete a resume from private Storage, database, and record an audit log."""
    return await service.delete_resume(current_user, resume_id)
