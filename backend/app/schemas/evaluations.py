"""Pydantic v2 schemas for AI quality, safety, and monitoring evaluation runs (Phase 8)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

EvaluationSuiteName = Literal["phase8_full_suite", "safety_and_governance_baseline"]


class EvaluationRunCreateRequest(BaseModel):
    """Trigger an offline deterministic evaluation suite for the active organization."""

    suite_name: EvaluationSuiteName = "phase8_full_suite"


class EvaluationRunItem(BaseModel):
    """Summary metadata for a single evaluation run."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    organization_id: UUID
    suite_name: str
    model_name: str
    status: str = "completed"
    metrics: dict[str, Any] = Field(default_factory=dict)
    pass_rate: float | None = None
    total_cases: int = 0
    passed_cases: int = 0
    latency_ms: int | None = None
    token_usage: dict[str, Any] = Field(default_factory=dict)
    estimated_cost_usd: float | None = None
    telemetry_available: bool = False
    report_summary: str | None = None
    created_by: UUID | None = None
    created_at: datetime | None = None


class EvaluationCaseItem(BaseModel):
    """Single case outcome recorded under an evaluation run."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    organization_id: UUID
    evaluation_run_id: UUID
    case_name: str
    category: str | None = None
    input_payload: dict[str, Any] = Field(default_factory=dict)
    expected_output: dict[str, Any] = Field(default_factory=dict)
    actual_output: dict[str, Any] = Field(default_factory=dict)
    score: float | None = None
    passed: bool = False
    latency_ms: int | None = None
    notes: str | None = None
    created_at: datetime | None = None


class EvaluationRunListResponse(BaseModel):
    """Paginated list of evaluation runs."""

    items: list[EvaluationRunItem] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 20


class EvaluationRunDetailResponse(BaseModel):
    """Evaluation run header paired with all case results."""

    run: EvaluationRunItem
    cases: list[EvaluationCaseItem] = Field(default_factory=list)


class EvaluationCategoryMetric(BaseModel):
    """Real aggregated pass rate and latency for one evaluation category."""

    category: str
    total_cases: int = 0
    passed_cases: int = 0
    failed_cases: int = 0
    pass_rate: float = 0.0
    avg_latency_ms: float | None = None


class EvaluationTrendPoint(BaseModel):
    """Single run data point for latency or cost trend charts."""

    run_id: str
    suite_name: str
    created_at: str | None = None
    value: float | None = None
    pass_rate: float | None = None
    telemetry_available: bool = False


class EvaluationFailureBucket(BaseModel):
    """Grouped failure counts by category and short reason."""

    category: str
    reason: str
    count: int = 0


class EvaluationSummaryResponse(BaseModel):
    """Org-scoped aggregate KPIs, category breakdowns, and trend series from real runs."""

    total_runs: int = 0
    overall_success_rate: float | None = None
    avg_latency_ms: float | None = None
    total_estimated_cost_usd: float | None = None
    telemetry_available: bool = False
    category_metrics: list[EvaluationCategoryMetric] = Field(default_factory=list)
    latency_trends: list[EvaluationTrendPoint] = Field(default_factory=list)
    cost_trends: list[EvaluationTrendPoint] = Field(default_factory=list)
    failure_breakdown: list[EvaluationFailureBucket] = Field(default_factory=list)
    recent_runs: list[EvaluationRunItem] = Field(default_factory=list)


class ObservabilityToolCallItem(BaseModel):
    """Redacted telemetry record for a single tool invocation."""

    id: UUID | str | None = None
    tool_name: str
    status: str = "completed"
    requires_approval: bool = False
    approval_request_id: UUID | str | None = None
    duration_ms: int | None = None
    tool_input: dict[str, Any] = Field(default_factory=dict)
    tool_output: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime | str | None = None


class ObservabilityRunItem(BaseModel):
    """Redacted agent run record paired with its tool call trace."""

    id: UUID | str
    organization_id: UUID | str
    user_id: UUID | str | None = None
    workflow_name: str
    status: str = "completed"
    input_summary: str | None = None
    output_summary: str | None = None
    latency_ms: int | None = None
    token_usage: dict[str, Any] = Field(default_factory=dict)
    estimated_cost_usd: float | None = None
    error_message: str | None = None
    tool_calls: list[ObservabilityToolCallItem] = Field(default_factory=list)
    created_at: datetime | str | None = None


class ObservabilityListResponse(BaseModel):
    """Paginated org-scoped agent observability feed."""

    items: list[ObservabilityRunItem] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 20
    telemetry_available: bool = False
