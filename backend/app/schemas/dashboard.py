"""Schemas for dashboard overview analytics and activity feeds."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.audit import AuditLogItem

DashboardDateRange = Literal["7d", "30d", "90d", "all"]


class DashboardCounts(BaseModel):
    """Organization-scoped entity counts and KPI metrics."""

    candidates: int = 0
    resumes: int = 0
    candidates_processed: int = 0
    active_jobs: int = 0
    avg_match_score: float | None = None
    pending_approvals: int = 0
    upcoming_interviews: int = 0


class DashboardCountsResponse(BaseModel):
    """Lightweight badge counts for AppShell sidebar/navigation."""

    organization_id: UUID
    pending_approvals: int = 0
    upcoming_interviews: int = 0
    active_jobs: int = 0
    candidates: int = 0


class PipelineStageCount(BaseModel):
    """Candidate count for a single recruitment pipeline stage."""

    stage: str
    count: int = 0


class MatchScoreBucket(BaseModel):
    """Candidate-job match count for a score range bucket."""

    bucket: str
    count: int = 0


class ActivitySeriesPoint(BaseModel):
    """Daily recruiting and AI activity counts."""

    date: str
    candidates: int = 0
    matches: int = 0
    agent_runs: int = 0


class RecentCandidateSummary(BaseModel):
    """Summary of a recently added candidate."""

    id: UUID
    full_name: str
    current_title: str | None = None
    location: str | None = None
    pipeline_stage: str = "new"
    created_at: datetime | None = None


class RecentJobMatchSummary(BaseModel):
    """Summary of a recent candidate-to-job match evaluation."""

    id: UUID
    candidate_id: UUID
    job_id: UUID
    candidate_name: str | None = None
    job_title: str | None = None
    overall_score: float
    model_version: str | None = None
    created_at: datetime | None = None


class AgentRunSummary(BaseModel):
    """Summary of a recent AI workflow execution."""

    id: UUID
    workflow_name: str
    status: str
    output_summary: str | None = None
    latency_ms: int | None = None
    created_at: datetime


class PendingApprovalSummary(BaseModel):
    """Summary of a pending human-in-the-loop approval request."""

    id: UUID
    action_type: str
    target_entity_type: str | None = None
    target_entity_id: UUID | None = None
    rationale: str | None = None
    status: str
    created_at: datetime


class UpcomingInterviewSummary(BaseModel):
    """Summary of an upcoming scheduled interview."""

    id: UUID
    candidate_id: UUID | None = None
    job_id: UUID | None = None
    candidate_name: str | None = None
    job_title: str | None = None
    scheduled_start: datetime | None = None
    interview_type: str | None = None
    status: str


class DashboardOverviewResponse(BaseModel):
    """Aggregated overview payload for the HirePilot AI organization workspace."""

    organization_id: UUID
    date_range: DashboardDateRange = "30d"
    counts: DashboardCounts
    pipeline_breakdown: list[PipelineStageCount] = Field(default_factory=list)
    match_distribution: list[MatchScoreBucket] = Field(default_factory=list)
    activity_series: list[ActivitySeriesPoint] = Field(default_factory=list)
    recent_candidates: list[RecentCandidateSummary] = Field(default_factory=list)
    recent_job_matches: list[RecentJobMatchSummary] = Field(default_factory=list)
    pending_approvals: list[PendingApprovalSummary] = Field(default_factory=list)
    upcoming_interviews: list[UpcomingInterviewSummary] = Field(default_factory=list)
    recent_agent_runs: list[AgentRunSummary] = Field(default_factory=list)
    recent_audit_logs: list[AuditLogItem] = Field(default_factory=list)
