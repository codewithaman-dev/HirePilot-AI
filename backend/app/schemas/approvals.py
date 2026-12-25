"""Pydantic v2 schemas for Human-in-the-Loop approval requests (Phase 7 extended)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.agents.base import contains_protected_attribute_keys
from app.tools.adapters import validate_timezone

ApprovalStatusLiteral = Literal[
    "pending",
    "approved",
    "rejected",
    "executed",
    "cancelled",
    "expired",
    "failed",
]
ApprovalActionType = Literal[
    "schedule_interview",
    "update_candidate_stage",
    "draft_outreach",
    "check_calendar",
    "create_interview",
    "send_email",
]
ApprovalTargetType = Literal["candidate", "job", "interview"]


def _validate_iana_timezone(value: str) -> str:
    return validate_timezone(value)


class ApprovalAuditEntry(BaseModel):
    """Single chronological audit event tied to an approval request."""

    id: UUID | str | None = None
    action: str
    actor_id: UUID | str | None = None
    actor_type: str = "user"
    details: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime | str | None = None


class ApprovalCreateRequest(BaseModel):
    """Create a pending human-in-the-loop approval request."""

    action_type: ApprovalActionType
    target_entity_type: ApprovalTargetType = "candidate"
    target_entity_id: UUID
    payload: dict[str, Any] = Field(default_factory=dict)
    rationale: str | None = Field(default=None, max_length=2000)
    job_id: UUID | None = None
    recipient: str | None = Field(default=None, max_length=254)
    proposed_start: datetime | None = None
    proposed_end: datetime | None = None
    expires_in_hours: int = Field(default=24, ge=1, le=168)
    timezone: str = Field(default="UTC", max_length=64)

    @field_validator("payload")
    @classmethod
    def reject_protected_attributes(cls, value: dict[str, Any]) -> dict[str, Any]:
        forbidden = contains_protected_attribute_keys(value)
        if forbidden:
            raise ValueError(
                f"Protected attributes are prohibited in approval payloads: {', '.join(forbidden)}"
            )
        return value

    @field_validator("timezone")
    @classmethod
    def check_timezone(cls, value: str) -> str:
        return _validate_iana_timezone(value)

    @model_validator(mode="after")
    def check_proposed_window(self) -> "ApprovalCreateRequest":
        if (
            self.proposed_start is not None
            and self.proposed_end is not None
            and self.proposed_end <= self.proposed_start
        ):
            raise ValueError("proposed_end must be after proposed_start")
        return self


class ApprovalDecisionRequest(BaseModel):
    """Approve or reject a pending approval request with optional tamper checks."""

    decision: Literal["approved", "rejected"]
    review_notes: str | None = Field(default=None, max_length=2000)
    rejection_reason: str | None = Field(default=None, max_length=2000)
    expected_payload_hash: str | None = Field(default=None, max_length=128)
    expected_action_type: str | None = Field(default=None, max_length=64)

    @model_validator(mode="after")
    def normalize_reason_fields(self) -> "ApprovalDecisionRequest":
        if self.decision == "rejected":
            effective = (self.rejection_reason or self.review_notes or "").strip()
            if effective:
                self.rejection_reason = effective
                if not (self.review_notes or "").strip():
                    self.review_notes = effective
        return self


class ApprovalRequestItem(BaseModel):
    """Serialized approval request with enriched labels, execution state, and metadata."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    organization_id: UUID
    action_type: str
    target_entity_type: str
    target_entity_id: UUID | None = None
    target_label: str | None = None
    job_id: UUID | None = None
    job_title: str | None = None
    recipient: str | None = None
    proposed_start: datetime | None = None
    proposed_end: datetime | None = None
    expires_at: datetime | None = None
    payload_hash: str | None = None
    payload: dict[str, Any] = Field(default_factory=dict)
    rationale: str | None = None
    status: ApprovalStatusLiteral = "pending"
    requested_by: UUID | None = None
    requester_name: str | None = None
    reviewed_by: UUID | None = None
    reviewer_name: str | None = None
    reviewed_at: datetime | None = None
    review_notes: str | None = None
    execution_result: dict[str, Any] = Field(default_factory=dict)
    execution_error: str | None = None
    executed_at: datetime | None = None
    is_mock_provider: bool = False
    provider: str | None = None
    audit_history: list[ApprovalAuditEntry] | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class ApprovalDetailResponse(ApprovalRequestItem):
    """Approval detail response always including chronological audit history."""

    audit_history: list[ApprovalAuditEntry] = Field(default_factory=list)


class ApprovalListResponse(BaseModel):
    """Paginated list of organization-scoped approval requests."""

    items: list[ApprovalRequestItem] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 20
