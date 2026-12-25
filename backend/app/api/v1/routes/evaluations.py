"""Organization-scoped AI quality, safety, and observability evaluation endpoints."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from app.core.audit import AuditService, get_audit_service
from app.core.config import Settings, get_settings
from app.core.permissions import Permission, require_permission
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient, get_supabase_client
from app.schemas.evaluations import (
    EvaluationRunCreateRequest,
    EvaluationRunDetailResponse,
    EvaluationRunListResponse,
    EvaluationSummaryResponse,
    ObservabilityListResponse,
)
from app.services.evaluation_service import EvaluationService

router = APIRouter(prefix="/evaluations", tags=["Evaluations"])


def get_evaluation_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
    audit: AuditService = Depends(get_audit_service),
    settings: Settings = Depends(get_settings),
) -> EvaluationService:
    return EvaluationService(supabase=supabase, audit=audit, settings=settings)


@router.get(
    "/summary",
    response_model=EvaluationSummaryResponse,
    summary="Get real aggregated evaluation metrics, category scores, and trend series",
)
async def get_evaluation_summary(
    current_user: CurrentUser = Depends(require_permission(Permission.EVALUATIONS_READ)),
    service: EvaluationService = Depends(get_evaluation_service),
) -> EvaluationSummaryResponse:
    return await service.get_summary(current_user)


@router.get(
    "/observability",
    response_model=ObservabilityListResponse,
    summary="List redacted org-scoped agent runs and tool execution logs",
)
async def list_agent_observability(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    status_filter: str | None = Query(default=None, alias="status", max_length=32),
    workflow_name: str | None = Query(default=None, max_length=120),
    current_user: CurrentUser = Depends(require_permission(Permission.EVALUATIONS_READ)),
    service: EvaluationService = Depends(get_evaluation_service),
) -> ObservabilityListResponse:
    return await service.list_observability(
        current_user,
        page=page,
        page_size=page_size,
        status_filter=status_filter,
        workflow_name=workflow_name,
    )


@router.get("/runs", response_model=EvaluationRunListResponse, summary="List evaluation runs")
async def list_evaluation_runs(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: CurrentUser = Depends(require_permission(Permission.EVALUATIONS_READ)),
    service: EvaluationService = Depends(get_evaluation_service),
) -> EvaluationRunListResponse:
    return await service.list_runs(current_user, page=page, page_size=page_size)


@router.get(
    "/runs/{run_id}",
    response_model=EvaluationRunDetailResponse,
    summary="Get evaluation run and case outcomes",
)
async def get_evaluation_run(
    run_id: UUID,
    current_user: CurrentUser = Depends(require_permission(Permission.EVALUATIONS_READ)),
    service: EvaluationService = Depends(get_evaluation_service),
) -> EvaluationRunDetailResponse:
    return await service.get_run_detail(current_user, run_id)


@router.post(
    "/runs",
    response_model=EvaluationRunDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Run deterministic evaluation suite",
)
async def create_evaluation_run(
    payload: EvaluationRunCreateRequest | None = None,
    current_user: CurrentUser = Depends(require_permission(Permission.EVALUATIONS_WRITE)),
    service: EvaluationService = Depends(get_evaluation_service),
) -> EvaluationRunDetailResponse:
    return await service.run_suite(current_user, payload or EvaluationRunCreateRequest())
