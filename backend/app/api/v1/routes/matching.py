"""Organization-scoped deterministic candidate-to-job matching routes."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response

from app.core.audit import AuditService, get_audit_service
from app.core.permissions import Permission, require_permission
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient, get_supabase_client
from app.schemas.matching import (
    CandidateMatchItem,
    MatchListResponse,
    MatchRunRequest,
    MatchRunResponse,
)
from app.services.matching_service import MatchingService

router = APIRouter(prefix="/matching", tags=["Matching"])


def get_matching_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
    audit: AuditService = Depends(get_audit_service),
) -> MatchingService:
    return MatchingService(supabase=supabase, audit=audit)


@router.post(
    "/jobs/{job_id}/run",
    response_model=MatchRunResponse,
    summary="Run or refresh deterministic candidate matching for a job",
)
async def run_job_matching(
    job_id: UUID,
    payload: MatchRunRequest | None = None,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_WRITE)),
    service: MatchingService = Depends(get_matching_service),
) -> MatchRunResponse:
    """Score organization candidates against a job and upsert persisted match results."""
    return await service.run_job_matching(
        current_user,
        job_id,
        payload or MatchRunRequest(),
    )


@router.get(
    "/jobs/{job_id}",
    response_model=MatchListResponse,
    summary="List persisted candidate matches for a job",
)
async def list_job_matches(
    job_id: UUID,
    min_score: float | None = Query(default=None, ge=0.0, le=100.0),
    skill: str | None = Query(default=None, max_length=100),
    search: str | None = Query(default=None, max_length=200),
    sort_by: Literal["overall_score", "matched_at"] = Query(default="overall_score"),
    sort_order: Literal["asc", "desc"] = Query(default="desc"),
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: MatchingService = Depends(get_matching_service),
) -> MatchListResponse:
    """Return persisted, filtered, and sorted candidate matches for a job."""
    return await service.list_job_matches(
        current_user,
        job_id,
        min_score=min_score,
        skill=skill,
        search=search,
        sort_by=sort_by,
        sort_order=sort_order,
    )


@router.get(
    "/jobs/{job_id}/export",
    summary="Export persisted job matches as CSV or JSON attachment",
)
async def export_job_matches(
    job_id: UUID,
    export_format: Literal["csv", "json"] = Query(default="csv", alias="format"),
    min_score: float | None = Query(default=None, ge=0.0, le=100.0),
    skill: str | None = Query(default=None, max_length=100),
    search: str | None = Query(default=None, max_length=200),
    sort_by: Literal["overall_score", "matched_at"] = Query(default="overall_score"),
    sort_order: Literal["asc", "desc"] = Query(default="desc"),
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: MatchingService = Depends(get_matching_service),
) -> Response:
    """Export filtered candidate matches with CSV formula-injection protection."""
    content, media_type, filename = await service.export_job_matches(
        current_user,
        job_id,
        export_format=export_format,
        min_score=min_score,
        skill=skill,
        search=search,
        sort_by=sort_by,
        sort_order=sort_order,
    )
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
        },
    )


@router.get(
    "/{match_id}",
    response_model=CandidateMatchItem,
    summary="Get single candidate-job match detail",
)
async def get_match_detail(
    match_id: UUID,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: MatchingService = Depends(get_matching_service),
) -> CandidateMatchItem:
    """Return full rubric breakdown and evidence citations for a match record."""
    return await service.get_match_detail(current_user, match_id)
