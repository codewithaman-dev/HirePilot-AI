"""Pydantic v2 contracts for LangGraph recruitment agent runs and typed tool arguments."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal
from urllib.parse import urlparse
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.agents.base import contains_protected_attribute_keys
from app.schemas.assistant import AssistantMessageItem, ConversationSummary
from app.schemas.interviews import InterviewTypeLiteral
from app.schemas.rag import AssistantCitation

AgentIntent = Literal[
    "candidate_search",
    "job_matching",
    "resume_qa",
    "candidate_summary",
    "candidate_comparison",
    "interview_scheduling",
    "approval_request",
    "general",
]

ToolStepStatus = Literal[
    "pending",
    "running",
    "completed",
    "awaiting_approval",
    "blocked",
    "failed",
    "timed_out",
]

PipelineStageLiteral = Literal[
    "new",
    "parsed",
    "matched",
    "interviewing",
    "offer",
    "hired",
    "rejected",
]

JobStatusLiteral = Literal["draft", "open", "paused", "closed", "archived"]

EmailPurposeLiteral = Literal[
    "outreach",
    "interview_invite",
    "follow_up",
    "rejection",
    "offer",
    "general",
]


def _find_protected_keys_recursive(payload: Any) -> list[str]:
    found: set[str] = set()
    if isinstance(payload, dict):
        found.update(contains_protected_attribute_keys(payload))
        for value in payload.values():
            found.update(_find_protected_keys_recursive(value))
    elif isinstance(payload, list):
        for item in payload:
            found.update(_find_protected_keys_recursive(item))
    return sorted(found)


def _to_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _clean_required_text(value: str, field_name: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} cannot be blank")
    return cleaned


def _clean_skills(value: list[str] | None, *, max_items: int = 20) -> list[str]:
    if not value:
        return []
    cleaned: list[str] = []
    seen: set[str] = set()
    for item in value:
        token = str(item or "").strip()
        if not token:
            continue
        key = token.lower()
        if key not in seen:
            seen.add(key)
            cleaned.append(token[:80])
        if len(cleaned) >= max_items:
            break
    return cleaned


def _validate_meeting_url(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if any(ch.isspace() or ord(ch) < 32 for ch in cleaned):
        raise ValueError("meeting_link must not contain whitespace or control characters")
    parsed = urlparse(cleaned)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
        raise ValueError("meeting_link must be a valid http:// or https:// URL")
    return cleaned


class _StrictToolArgs(BaseModel):
    """Base model forbidding extra fields and rejecting protected-attribute keys."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    @model_validator(mode="before")
    @classmethod
    def _reject_protected_attributes(cls, data: Any) -> Any:
        if isinstance(data, dict):
            forbidden = _find_protected_keys_recursive(data)
            if forbidden:
                raise ValueError(
                    f"Protected attributes are prohibited in tool arguments: {', '.join(forbidden)}"
                )
        return data


class SearchCandidatesArgs(_StrictToolArgs):
    """Arguments for searching organization-scoped candidates."""

    query: str = Field(..., min_length=1, max_length=500)
    skills: list[str] = Field(default_factory=list, max_length=20)
    pipeline_stage: PipelineStageLiteral | None = None
    min_experience: float | None = Field(default=None, ge=0.0, le=60.0)
    limit: int = Field(default=10, ge=1, le=25)

    @field_validator("query")
    @classmethod
    def _check_query(cls, value: str) -> str:
        return _clean_required_text(value, "query")

    @field_validator("skills")
    @classmethod
    def _check_skills(cls, value: list[str]) -> list[str]:
        return _clean_skills(value, max_items=20)


class GetCandidateDetailsArgs(_StrictToolArgs):
    """Arguments for loading a single candidate profile inside the active organization."""

    candidate_id: UUID


class MatchJobDescriptionArgs(_StrictToolArgs):
    """Arguments for ranking organization candidates against a job description."""

    job_id: UUID
    candidate_ids: list[UUID] | None = Field(default=None, max_length=50)
    top_k: int = Field(default=10, ge=1, le=25)


class SearchResumeKnowledgeArgs(_StrictToolArgs):
    """Arguments for semantic pgvector resume knowledge retrieval."""

    query: str = Field(..., min_length=1, max_length=1000)
    candidate_id: UUID | None = None
    job_id: UUID | None = None
    top_k: int = Field(default=8, ge=1, le=20)
    min_similarity: float = Field(default=0.55, ge=0.0, le=1.0)

    @field_validator("query")
    @classmethod
    def _check_query(cls, value: str) -> str:
        return _clean_required_text(value, "query")


class ListJobsArgs(_StrictToolArgs):
    """Arguments for listing organization-scoped job requisitions."""

    status: JobStatusLiteral | None = None
    search: str | None = Field(default=None, max_length=200)
    limit: int = Field(default=10, ge=1, le=25)


class CheckCalendarArgs(_StrictToolArgs):
    """Arguments for checking interview availability (approval-gated)."""

    candidate_id: UUID | None = None
    start_after: datetime
    end_before: datetime
    duration_minutes: int = Field(default=45, ge=15, le=240)

    @model_validator(mode="after")
    def _check_window(self) -> "CheckCalendarArgs":
        if _to_utc(self.end_before) <= _to_utc(self.start_after):
            raise ValueError("end_before must be after start_after")
        return self


class CreateInterviewArgs(_StrictToolArgs):
    """Arguments for proposing/creating an interview event (approval-gated)."""

    candidate_id: UUID
    job_id: UUID | None = None
    scheduled_start: datetime
    scheduled_end: datetime
    interview_type: InterviewTypeLiteral = "video"
    meeting_link: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("meeting_link")
    @classmethod
    def _check_meeting_link(cls, value: str | None) -> str | None:
        return _validate_meeting_url(value)

    @model_validator(mode="after")
    def _check_window(self) -> "CreateInterviewArgs":
        if _to_utc(self.scheduled_end) <= _to_utc(self.scheduled_start):
            raise ValueError("scheduled_end must be after scheduled_start")
        return self


class SendEmailArgs(_StrictToolArgs):
    """Arguments for proposing/sending a candidate email (approval-gated)."""

    candidate_id: UUID
    subject: str = Field(..., min_length=1, max_length=200)
    body: str = Field(..., min_length=1, max_length=5000)
    purpose: EmailPurposeLiteral = "outreach"

    @field_validator("subject")
    @classmethod
    def _check_subject(cls, value: str) -> str:
        return _clean_required_text(value, "subject")

    @field_validator("body")
    @classmethod
    def _check_body(cls, value: str) -> str:
        return _clean_required_text(value, "body")


TOOL_ARG_SCHEMAS: dict[str, type[_StrictToolArgs]] = {
    "search_candidates": SearchCandidatesArgs,
    "get_candidate_details": GetCandidateDetailsArgs,
    "match_job_description": MatchJobDescriptionArgs,
    "search_resume_knowledge": SearchResumeKnowledgeArgs,
    "list_jobs": ListJobsArgs,
    "check_calendar": CheckCalendarArgs,
    "create_interview": CreateInterviewArgs,
    "send_email": SendEmailArgs,
}


class ToolActivityItem(BaseModel):
    """UI-safe telemetry item describing one tool step executed by the agent."""

    id: str
    tool_name: str
    status: ToolStepStatus
    requires_approval: bool = False
    arguments_summary: dict[str, Any] = Field(default_factory=dict)
    result_summary: dict[str, Any] | None = None
    error: str | None = None
    duration_ms: int | None = Field(default=None, ge=0)
    approval_request_id: UUID | None = None
    retries: int = Field(default=0, ge=0)
    is_mock: bool = False
    provider: str | None = None


class CandidateCardItem(BaseModel):
    """Compact candidate result card rendered inside agent chat responses."""

    id: UUID
    full_name: str
    current_title: str | None = None
    location: str | None = None
    years_experience: float | None = None
    pipeline_stage: str = "new"
    skills: list[str] = Field(default_factory=list)
    match_score: float | None = None
    summary: str | None = None


class ApprovalCheckpointItem(BaseModel):
    """Human-in-the-loop approval checkpoint surfaced during an agent turn."""

    id: UUID
    action_type: str
    target_entity_type: str
    target_entity_id: UUID | None = None
    target_label: str | None = None
    status: str = "pending"
    rationale: str | None = None
    payload_preview: dict[str, Any] = Field(default_factory=dict)
    is_mock_provider: bool = False
    provider: str | None = None


class AgentToolMetadata(BaseModel):
    """Public metadata for a registered recruitment agent tool."""

    name: str
    description: str
    requires_approval: bool = False
    allowed_roles: list[str] = Field(default_factory=list)
    provider_mode: Literal["local", "mock", "configured"] = "local"
    provider: str | None = None


class AgentRunRequest(BaseModel):
    """Request body for running one turn of the LangGraph recruitment agent."""

    model_config = ConfigDict(extra="forbid")

    content: str = Field(..., min_length=1, max_length=4000)
    candidate_id: UUID | None = None
    job_id: UUID | None = None
    top_k: int | None = Field(default=None, ge=1, le=30)
    min_similarity: float | None = Field(default=None, ge=0.0, le=1.0)

    @field_validator("content")
    @classmethod
    def _check_content(cls, value: str) -> str:
        return _clean_required_text(value, "content")


class AgentRunResponse(BaseModel):
    """Response payload returned after a synchronous or completed agent turn."""

    conversation: ConversationSummary
    user_message: AssistantMessageItem
    assistant_message: AssistantMessageItem
    intent: AgentIntent
    tool_activity: list[ToolActivityItem] = Field(default_factory=list)
    candidate_cards: list[CandidateCardItem] = Field(default_factory=list)
    sources: list[AssistantCitation] = Field(default_factory=list)
    approval_requests: list[ApprovalCheckpointItem] = Field(default_factory=list)
    execution_stats: dict[str, Any] = Field(default_factory=dict)
