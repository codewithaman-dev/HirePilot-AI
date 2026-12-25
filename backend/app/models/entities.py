"""Domain table constants, enums, and dataclasses mirroring Supabase tables."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from enum import Enum
from typing import Any
from uuid import UUID


class TableName(str, Enum):
    """Canonical Supabase public table names."""

    ORGANIZATIONS = "organizations"
    PROFILES = "profiles"
    ORGANIZATION_MEMBERS = "organization_members"
    CANDIDATES = "candidates"
    RESUMES = "resumes"
    JOBS = "jobs"
    CANDIDATE_JOB_MATCHES = "candidate_job_matches"
    RESUME_CHUNKS = "resume_chunks"
    INTERVIEW_EVENTS = "interview_events"
    APPROVAL_REQUESTS = "approval_requests"
    AGENT_RUNS = "agent_runs"
    AGENT_TOOL_LOGS = "agent_tool_logs"
    EVALUATION_RUNS = "evaluation_runs"
    EVALUATION_CASES = "evaluation_cases"
    AUDIT_LOGS = "audit_logs"
    CALENDAR_CONNECTIONS = "calendar_connections"
    CALENDAR_OAUTH_STATES = "calendar_oauth_states"


class MemberRole(str, Enum):
    OWNER = "owner"
    ADMIN = "admin"
    RECRUITER = "recruiter"
    HIRING_MANAGER = "hiring_manager"
    VIEWER = "viewer"


class PipelineStage(str, Enum):
    NEW = "new"
    PARSED = "parsed"
    MATCHED = "matched"
    INTERVIEWING = "interviewing"
    OFFER = "offer"
    HIRED = "hired"
    REJECTED = "rejected"


class MemberStatus(str, Enum):
    ACTIVE = "active"
    INVITED = "invited"
    SUSPENDED = "suspended"


class ParseStatus(str, Enum):
    PENDING = "pending"
    PROCESSING = "processing"
    PARSED = "parsed"
    FAILED = "failed"


class JobStatus(str, Enum):
    DRAFT = "draft"
    OPEN = "open"
    PAUSED = "paused"
    CLOSED = "closed"
    ARCHIVED = "archived"


class ApprovalStatus(str, Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    EXECUTED = "executed"
    CANCELLED = "cancelled"
    EXPIRED = "expired"
    FAILED = "failed"


class InterviewStatus(str, Enum):
    SCHEDULED = "scheduled"
    COMPLETED = "completed"
    CANCELLED = "cancelled"
    RESCHEDULED = "rescheduled"
    NO_SHOW = "no_show"


class AgentRunStatus(str, Enum):
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    AWAITING_APPROVAL = "awaiting_approval"
    CANCELLED = "cancelled"


class ToolLogStatus(str, Enum):
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    BLOCKED = "blocked"
    AWAITING_APPROVAL = "awaiting_approval"


class ActorType(str, Enum):
    USER = "user"
    AGENT = "agent"
    SYSTEM = "system"


@dataclass(slots=True)
class Organization:
    id: UUID
    name: str
    slug: str
    organization_type: str | None = None
    team_size: str | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


@dataclass(slots=True)
class Profile:
    id: UUID
    email: str
    full_name: str | None = None
    avatar_url: str | None = None
    role_in_organization: str | None = None
    onboarding_completed: bool = False
    onboarding_completed_at: datetime | None = None
    default_organization_id: UUID | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


@dataclass(slots=True)
class OrganizationMember:
    id: UUID
    organization_id: UUID
    user_id: UUID
    role: MemberRole = MemberRole.VIEWER
    status: MemberStatus = MemberStatus.ACTIVE
    created_at: datetime | None = None
    updated_at: datetime | None = None


@dataclass(slots=True)
class Candidate:
    id: UUID
    organization_id: UUID
    full_name: str
    email: str | None = None
    phone: str | None = None
    location: str | None = None
    current_title: str | None = None
    years_experience: Decimal | None = None
    skills: list[Any] = field(default_factory=list)
    education: list[Any] = field(default_factory=list)
    work_history: list[Any] = field(default_factory=list)
    summary: str | None = None
    source: str | None = None
    pipeline_stage: PipelineStage = PipelineStage.NEW
    created_by: UUID | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


@dataclass(slots=True)
class Resume:
    id: UUID
    organization_id: UUID
    storage_path: str
    file_name: str
    mime_type: str
    file_size_bytes: int
    candidate_id: UUID | None = None
    storage_bucket: str = "resumes"
    sha256_hash: str | None = None
    parse_status: ParseStatus = ParseStatus.PENDING
    raw_text: str | None = None
    extracted_json: dict[str, Any] = field(default_factory=dict)
    prompt_injection_flags: list[str] = field(default_factory=list)
    uploaded_by: UUID | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


@dataclass(slots=True)
class Job:
    id: UUID
    organization_id: UUID
    title: str
    description_text: str
    department: str | None = None
    location: str | None = None
    employment_type: str | None = None
    requirements_json: dict[str, Any] = field(default_factory=dict)
    rubric_json: dict[str, Any] = field(default_factory=dict)
    status: JobStatus = JobStatus.DRAFT
    created_by: UUID | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


@dataclass(slots=True)
class CandidateJobMatch:
    id: UUID
    organization_id: UUID
    job_id: UUID
    candidate_id: UUID
    overall_score: Decimal
    rubric_breakdown: dict[str, Any] = field(default_factory=dict)
    evidence_citations: list[dict[str, Any]] = field(default_factory=list)
    limitations: str | None = None
    model_version: str | None = None
    created_by: UUID | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


@dataclass(slots=True)
class ResumeChunk:
    id: UUID
    organization_id: UUID
    resume_id: UUID
    chunk_index: int
    content: str
    candidate_id: UUID | None = None
    embedding: list[float] | None = None
    metadata: dict[str, Any] = field(default_factory=dict)
    created_at: datetime | None = None


@dataclass(slots=True)
class InterviewEvent:
    id: UUID
    organization_id: UUID
    candidate_id: UUID
    scheduled_start: datetime
    scheduled_end: datetime
    job_id: UUID | None = None
    approval_request_id: UUID | None = None
    interview_type: str = "video"
    meeting_link: str | None = None
    status: InterviewStatus = InterviewStatus.SCHEDULED
    notes: str | None = None
    created_by: UUID | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


@dataclass(slots=True)
class ApprovalRequest:
    id: UUID
    organization_id: UUID
    action_type: str
    target_entity_type: str
    target_entity_id: UUID | None = None
    payload: dict[str, Any] = field(default_factory=dict)
    rationale: str | None = None
    status: ApprovalStatus = ApprovalStatus.PENDING
    requested_by: UUID | None = None
    reviewed_by: UUID | None = None
    reviewed_at: datetime | None = None
    review_notes: str | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


@dataclass(slots=True)
class AgentRun:
    id: UUID
    organization_id: UUID
    workflow_name: str
    user_id: UUID | None = None
    input_summary: str | None = None
    output_summary: str | None = None
    status: AgentRunStatus = AgentRunStatus.COMPLETED
    latency_ms: int | None = None
    token_usage: dict[str, Any] = field(default_factory=dict)
    created_at: datetime | None = None
    updated_at: datetime | None = None


@dataclass(slots=True)
class AgentToolLog:
    id: UUID
    organization_id: UUID
    agent_run_id: UUID
    tool_name: str
    tool_input: dict[str, Any] = field(default_factory=dict)
    tool_output: dict[str, Any] = field(default_factory=dict)
    status: ToolLogStatus = ToolLogStatus.COMPLETED
    requires_approval: bool = False
    approval_request_id: UUID | None = None
    duration_ms: int | None = None
    created_at: datetime | None = None


@dataclass(slots=True)
class EvaluationRun:
    id: UUID
    organization_id: UUID
    suite_name: str
    model_name: str
    metrics: dict[str, Any] = field(default_factory=dict)
    pass_rate: Decimal | None = None
    total_cases: int = 0
    passed_cases: int = 0
    created_by: UUID | None = None
    created_at: datetime | None = None


@dataclass(slots=True)
class EvaluationCase:
    id: UUID
    organization_id: UUID
    evaluation_run_id: UUID
    case_name: str
    input_payload: dict[str, Any] = field(default_factory=dict)
    expected_output: dict[str, Any] = field(default_factory=dict)
    actual_output: dict[str, Any] = field(default_factory=dict)
    score: Decimal | None = None
    passed: bool = False
    notes: str | None = None
    created_at: datetime | None = None


@dataclass(slots=True)
class AuditLog:
    id: UUID
    organization_id: UUID
    action: str
    entity_type: str
    actor_id: UUID | None = None
    actor_type: ActorType = ActorType.USER
    entity_id: UUID | None = None
    details: dict[str, Any] = field(default_factory=dict)
    created_at: datetime | None = None
