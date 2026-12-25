"""Pydantic v2 schemas for interview scheduling, timezones, and conflict checks."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.tools.adapters import validate_timezone as _validate_timezone

InterviewStatusLiteral = Literal["scheduled", "completed", "cancelled", "rescheduled", "no_show"]
InterviewTypeLiteral = Literal["video", "phone", "technical", "panel", "onsite"]


def _validate_http_url(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if not cleaned.lower().startswith(("http://", "https://")):
        raise ValueError("meeting_link must start with http:// or https://")
    return cleaned


def validate_iana_timezone(value: str | None) -> str:
    return _validate_timezone(value)


class InterviewConflictItem(BaseModel):
    """Conflicting non-cancelled interview window detected inside the organization."""

    id: UUID
    candidate_id: UUID | None = None
    candidate_name: str | None = None
    scheduled_start: datetime
    scheduled_end: datetime
    status: str = "scheduled"
    interview_type: str | None = None
    interviewer_email: str | None = None


class InterviewConflictCheckRequest(BaseModel):
    """Check whether a proposed interview slot overlaps existing organization events."""

    scheduled_start: datetime
    scheduled_end: datetime
    exclude_interview_id: UUID | None = None
    candidate_id: UUID | None = None
    interviewer_email: str | None = Field(default=None, max_length=254)

    @model_validator(mode="after")
    def check_time_range(self) -> "InterviewConflictCheckRequest":
        if self.scheduled_end <= self.scheduled_start:
            raise ValueError("scheduled_end must be after scheduled_start")
        return self


class InterviewConflictCheckResponse(BaseModel):
    """Result of checking a candidate interview time slot for conflicts."""

    has_conflicts: bool = False
    conflicts: list[InterviewConflictItem] = Field(default_factory=list)


class InterviewCreateRequest(BaseModel):
    """Create a scheduled interview event inside the active organization."""

    candidate_id: UUID
    job_id: UUID | None = None
    approval_request_id: UUID | None = None
    scheduled_start: datetime
    scheduled_end: datetime
    timezone: str = Field(default="UTC", max_length=64)
    interview_type: InterviewTypeLiteral = "video"
    interviewer_name: str | None = Field(default=None, max_length=160)
    interviewer_email: str | None = Field(default=None, max_length=254)
    meeting_link: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=4000)
    allow_conflicts: bool = False

    @field_validator("meeting_link")
    @classmethod
    def check_meeting_link(cls, value: str | None) -> str | None:
        return _validate_http_url(value)

    @field_validator("timezone")
    @classmethod
    def check_timezone(cls, value: str) -> str:
        return validate_iana_timezone(value)

    @model_validator(mode="after")
    def check_time_range(self) -> "InterviewCreateRequest":
        if self.scheduled_end <= self.scheduled_start:
            raise ValueError("scheduled_end must be after scheduled_start")
        return self


class InterviewUpdateRequest(BaseModel):
    """Update status, schedule window, timezone, interviewer, link, or notes."""

    scheduled_start: datetime | None = None
    scheduled_end: datetime | None = None
    timezone: str | None = Field(default=None, max_length=64)
    interview_type: InterviewTypeLiteral | None = None
    interviewer_name: str | None = Field(default=None, max_length=160)
    interviewer_email: str | None = Field(default=None, max_length=254)
    meeting_link: str | None = Field(default=None, max_length=500)
    status: InterviewStatusLiteral | None = None
    notes: str | None = Field(default=None, max_length=4000)
    allow_conflicts: bool = False

    @field_validator("meeting_link")
    @classmethod
    def check_meeting_link(cls, value: str | None) -> str | None:
        return _validate_http_url(value)

    @field_validator("timezone")
    @classmethod
    def check_timezone(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return validate_iana_timezone(value)

    @model_validator(mode="after")
    def check_time_range(self) -> "InterviewUpdateRequest":
        if (
            self.scheduled_start is not None
            and self.scheduled_end is not None
            and self.scheduled_end <= self.scheduled_start
        ):
            raise ValueError("scheduled_end must be after scheduled_start")
        return self


class InterviewEventItem(BaseModel):
    """Serialized interview event enriched with candidate/job labels and provider status."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    organization_id: UUID
    candidate_id: UUID
    candidate_name: str | None = None
    job_id: UUID | None = None
    job_title: str | None = None
    approval_request_id: UUID | None = None
    scheduled_start: datetime
    scheduled_end: datetime
    timezone: str = "UTC"
    interview_type: str = "video"
    interviewer_name: str | None = None
    interviewer_email: str | None = None
    meeting_link: str | None = None
    calendar_provider: str = "demo_calendar"
    external_event_id: str | None = None
    external_event_url: str | None = None
    is_demo_event: bool = True
    status: InterviewStatusLiteral = "scheduled"
    notes: str | None = None
    conflicts: list[InterviewConflictItem] = Field(default_factory=list)
    created_by: UUID | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class InterviewListResponse(BaseModel):
    """Paginated list of organization-scoped interview events."""

    items: list[InterviewEventItem] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 20


class InterviewDeleteResponse(BaseModel):
    """Response confirming interview deletion."""

    deleted: bool = True
    id: UUID
