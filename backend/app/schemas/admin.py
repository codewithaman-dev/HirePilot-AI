"""Pydantic v2 schemas for Phase 11 platform Super Admin endpoints (/api/v1/admin/*)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

ALLOWED_FEATURE_FLAGS: frozenset[str] = frozenset(
    {"rag_assistant", "ai_matching", "interview_scheduling", "evaluations"}
)

AccountStatusLiteral = Literal["active", "suspended"]
OrganizationStatusLiteral = Literal["active", "suspended"]
OrgMemberRoleLiteral = Literal["owner", "admin", "recruiter", "hiring_manager", "viewer"]
AuditOutcomeLiteral = Literal["success", "failure", "denied"]


class AdminTimeSeriesPoint(BaseModel):
    """Single day bucket for admin overview growth/activity charts."""

    date: str
    count: int = Field(default=0, ge=0)


class AdminAuditLogItem(BaseModel):
    """Normalized platform or organization audit log entry (redacted details)."""

    id: str
    scope: Literal["platform", "organization"] = "platform"
    organization_id: UUID | None = None
    actor_id: UUID | None = None
    actor_email: str | None = None
    action: str
    target_type: str
    target_id: str | None = None
    outcome: AuditOutcomeLiteral = "success"
    details: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime | None = None


class AdminAuditLogListResponse(BaseModel):
    """Paginated list of normalized audit logs."""

    items: list[AdminAuditLogItem] = Field(default_factory=list)
    total: int = Field(default=0, ge=0)
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)


class AdminOverviewResponse(BaseModel):
    """Real platform-wide KPIs, daily growth series, and recent activity."""

    total_users: int = 0
    total_organizations: int = 0
    active_organizations: int = 0
    total_candidates: int = 0
    total_resumes: int = 0
    total_jobs: int = 0
    total_agent_runs: int = 0
    total_interviews: int = 0
    pending_approvals: int = 0
    avg_eval_pass_rate: float | None = None
    user_growth: list[AdminTimeSeriesPoint] = Field(default_factory=list)
    org_growth: list[AdminTimeSeriesPoint] = Field(default_factory=list)
    agent_usage: list[AdminTimeSeriesPoint] = Field(default_factory=list)
    platform_activity: list[AdminTimeSeriesPoint] = Field(default_factory=list)
    recent_activity: list[AdminAuditLogItem] = Field(default_factory=list)


class AdminUserMembershipSummary(BaseModel):
    """Organization membership row attached to a platform user."""

    organization_id: UUID
    organization_name: str | None = None
    role: str
    status: str = "active"
    created_at: datetime | None = None


class AdminUserItem(BaseModel):
    """Platform user list entry."""

    id: UUID
    email: str | None = None
    full_name: str | None = None
    is_super_admin: bool = False
    account_status: AccountStatusLiteral = "active"
    onboarding_completed: bool = False
    organization_count: int = 0
    memberships: list[AdminUserMembershipSummary] = Field(default_factory=list)
    created_at: datetime | None = None
    last_active_at: datetime | None = None


class AdminUserDetailResponse(AdminUserItem):
    """Detailed platform user record with memberships and recent audit trail."""

    role_in_organization: str | None = None
    default_organization_id: UUID | None = None
    recent_audit: list[AdminAuditLogItem] = Field(default_factory=list)


class AdminUserListResponse(BaseModel):
    """Paginated list of platform users."""

    items: list[AdminUserItem] = Field(default_factory=list)
    total: int = Field(default=0, ge=0)
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)


class AdminUserStatusUpdateRequest(BaseModel):
    """Activate or suspend a platform user account."""

    model_config = ConfigDict(extra="forbid")

    status: AccountStatusLiteral
    reason: str | None = Field(default=None, max_length=500)


class AdminUserRoleUpdateRequest(BaseModel):
    """Update a user's organization-level role (never allows promoting to super_admin)."""

    model_config = ConfigDict(extra="forbid")

    organization_id: UUID
    role: OrgMemberRoleLiteral


class AdminOrgItem(BaseModel):
    """Platform organization list entry with real entity counts."""

    id: UUID
    name: str
    slug: str
    organization_type: str | None = None
    team_size: str | None = None
    status: OrganizationStatusLiteral = "active"
    member_count: int = 0
    candidate_count: int = 0
    resume_count: int = 0
    job_count: int = 0
    agent_run_count: int = 0
    created_at: datetime | None = None


class AdminOrgMemberSummary(BaseModel):
    """Organization member summary shown on org detail drawer."""

    user_id: UUID
    email: str | None = None
    full_name: str | None = None
    role: str
    status: str = "active"
    created_at: datetime | None = None


class AdminOrgCandidateSummary(BaseModel):
    """Privacy-safe candidate metadata (explicitly excludes raw_text, email, phone, and storage URLs)."""

    id: UUID
    full_name: str
    current_title: str | None = None
    pipeline_stage: str = "new"
    created_at: datetime | None = None


class AdminOrgJobSummary(BaseModel):
    """Minimal job requisition summary shown on org detail drawer."""

    id: UUID
    title: str
    status: str = "draft"
    department: str | None = None
    created_at: datetime | None = None


class AdminOrgDetailResponse(AdminOrgItem):
    """Organization detail with members and privacy-safe candidate/job metadata."""

    members: list[AdminOrgMemberSummary] = Field(default_factory=list)
    candidates: list[AdminOrgCandidateSummary] = Field(default_factory=list)
    jobs: list[AdminOrgJobSummary] = Field(default_factory=list)


class AdminOrgListResponse(BaseModel):
    """Paginated list of organizations."""

    items: list[AdminOrgItem] = Field(default_factory=list)
    total: int = Field(default=0, ge=0)
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)


class AdminOrgStatusUpdateRequest(BaseModel):
    """Activate or suspend an organization."""

    model_config = ConfigDict(extra="forbid")

    status: OrganizationStatusLiteral
    reason: str | None = Field(default=None, max_length=500)


class AdminToolCallItem(BaseModel):
    """Redacted agent tool call metadata."""

    id: UUID
    tool_name: str
    status: str
    requires_approval: bool = False
    approval_request_id: UUID | None = None
    duration_ms: int | None = None
    tool_input: dict[str, Any] = Field(default_factory=dict)
    tool_output: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime | None = None


class AdminAgentRunItem(BaseModel):
    """Redacted platform-wide agent run record."""

    id: UUID
    organization_id: UUID
    user_id: UUID | None = None
    workflow_name: str
    status: str
    input_summary: str | None = None
    output_summary: str | None = None
    latency_ms: int | None = None
    token_usage: dict[str, Any] = Field(default_factory=dict)
    estimated_cost_usd: float | None = None
    error_message: str | None = None
    tool_calls: list[AdminToolCallItem] = Field(default_factory=list)
    created_at: datetime | None = None


class AdminAgentLogListResponse(BaseModel):
    """Paginated list of redacted platform-wide agent runs and tool calls."""

    items: list[AdminAgentRunItem] = Field(default_factory=list)
    total: int = Field(default=0, ge=0)
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)
    telemetry_available: bool = False


class AdminToolFrequencyItem(BaseModel):
    """Aggregate usage count for a tool across platform agent runs."""

    tool_name: str
    count: int = 0
    failed_count: int = 0


class AdminErrorBucketItem(BaseModel):
    """Grouped error bucket for AI monitoring."""

    category: str
    count: int = 0


class AdminAiMonitoringResponse(BaseModel):
    """Real platform-wide AI execution, latency, tool, and honest token/cost monitoring."""

    total_runs: int = 0
    completed_runs: int = 0
    failed_runs: int = 0
    avg_latency_ms: float | None = None
    total_input_tokens: int | None = None
    total_output_tokens: int | None = None
    total_estimated_cost_usd: float | None = None
    telemetry_available: bool = False
    top_tools: list[AdminToolFrequencyItem] = Field(default_factory=list)
    error_breakdown: list[AdminErrorBucketItem] = Field(default_factory=list)
    recent_runs: list[AdminAgentRunItem] = Field(default_factory=list)


class AdminPlatformSettingsResponse(BaseModel):
    """Non-secret platform settings plus read-only integration boolean status flags."""

    platform_name: str = "HirePilot AI"
    branding_subtitle: str = "Talent Operations"
    maintenance_mode: bool = False
    feature_flags: dict[str, bool] = Field(
        default_factory=lambda: {
            "rag_assistant": True,
            "ai_matching": True,
            "interview_scheduling": True,
            "evaluations": True,
        }
    )
    integrations: dict[str, bool] = Field(default_factory=dict)
    updated_by: UUID | None = None
    updated_at: datetime | None = None


class AdminPlatformSettingsUpdateRequest(BaseModel):
    """Mutable non-secret platform settings (forbids extra keys such as secrets or admin flags)."""

    model_config = ConfigDict(extra="forbid")

    platform_name: str | None = Field(default=None, min_length=2, max_length=80)
    branding_subtitle: str | None = Field(default=None, min_length=2, max_length=80)
    maintenance_mode: bool | None = None
    feature_flags: dict[str, bool] | None = None

    @field_validator("feature_flags")
    @classmethod
    def validate_feature_flags(cls, value: dict[str, bool] | None) -> dict[str, bool] | None:
        if value is None:
            return None
        unknown = sorted(set(value.keys()) - ALLOWED_FEATURE_FLAGS)
        if unknown:
            raise ValueError(f"Unsupported feature flag key(s): {', '.join(unknown)}")
        return {k: bool(v) for k, v in value.items()}
