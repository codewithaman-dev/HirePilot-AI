"""Organization-scoped candidate directory, detail, update, and deletion routes."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.core.audit import AuditService, get_audit_service
from app.core.permissions import Permission, require_permission
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient, get_supabase_client
from app.schemas.candidates import (
    CandidateDeleteResponse,
    CandidateDetailResponse,
    CandidateListResponse,
    CandidatePipelineStage,
    CandidateUpdateRequest,
)
from app.services.candidate_service import CandidateService

router = APIRouter(prefix="/candidates", tags=["Candidates"])


def get_candidate_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
    audit: AuditService = Depends(get_audit_service),
) -> CandidateService:
    return CandidateService(supabase=supabase, audit=audit)


@router.get(
    "",
    response_model=CandidateListResponse,
    summary="List organization candidates with search, filters, and pagination",
)
async def list_candidates(
    search: str | None = Query(default=None, max_length=200),
    pipeline_stage: CandidatePipelineStage | None = Query(default=None),
    parse_status: Literal["pending", "processing", "parsed", "failed"] | None = Query(default=None),
    skill: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: CandidateService = Depends(get_candidate_service),
) -> CandidateListResponse:
    """Return a paginated, filtered list of candidates in the active organization."""
    return await service.list_candidates(
        current_user,
        search=search,
        pipeline_stage=pipeline_stage,
        parse_status=parse_status,
        skill=skill,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/{candidate_id}",
    response_model=CandidateDetailResponse,
    summary="Get full candidate profile with linked resumes and confidence metadata",
)
async def get_candidate(
    candidate_id: UUID,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: CandidateService = Depends(get_candidate_service),
) -> CandidateDetailResponse:
    """Return full candidate details, structured experience/education, confidence scores, and resumes."""
    return await service.get_candidate(current_user, candidate_id)


@router.patch(
    "/{candidate_id}",
    response_model=CandidateDetailResponse,
    summary="Update candidate profile fields",
)
async def update_candidate(
    candidate_id: UUID,
    payload: CandidateUpdateRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_WRITE)),
    service: CandidateService = Depends(get_candidate_service),
) -> CandidateDetailResponse:
    """Edit curated candidate profile fields with validation and audit logging."""
    return await service.update_candidate(current_user, candidate_id, payload)


@router.delete(
    "/{candidate_id}",
    response_model=CandidateDeleteResponse,
    summary="Delete a candidate and optionally clean up associated resumes",
)
async def delete_candidate(
    candidate_id: UUID,
    delete_resumes: bool = Query(default=True),
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_DELETE)),
    service: CandidateService = Depends(get_candidate_service),
) -> CandidateDeleteResponse:
    """Delete a candidate within the active organization and safely clean up storage objects."""
    return await service.delete_candidate(
        current_user,
        candidate_id,
        delete_resumes=delete_resumes,
    )
