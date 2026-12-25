"""Pydantic v2 schemas for candidate directory, detailed profiles, updates, and deletion."""

from __future__ import annotations

from datetime import datetime
import re
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from pydantic_core import PydanticCustomError

from app.schemas.resumes import (
    FieldConfidence,
    ParsedCertificationItem,
    ParsedEducationItem,
    ParsedProjectItem,
    ParsedWorkExperienceItem,
    ResumeSummary,
)

CandidatePipelineStage = Literal[
    "new",
    "parsed",
    "matched",
    "interviewing",
    "offer",
    "hired",
    "rejected",
]

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _strip_optional_str(value: Any) -> str | None:
    if value is None:
        return None
    cleaned = str(value).strip()
    return cleaned or None


def _validate_http_url(value: Any) -> str | None:
    cleaned = _strip_optional_str(value)
    if cleaned is None:
        return None
    lowered = cleaned.lower()
    if not lowered.startswith(("http://", "https://")):
        raise PydanticCustomError(
            "invalid_url_scheme",
            "URL must start with http:// or https://",
        )
    return cleaned


class CandidateLinkedResume(ResumeSummary):
    """Linked resume metadata plus extracted text/payload for candidate profile preview."""

    raw_text: str | None = None
    extracted_json: dict[str, Any] = Field(default_factory=dict)


class CandidateListItem(BaseModel):
    """Organization-scoped candidate summary for directory listing and filtering."""

    model_config = ConfigDict(extra="ignore")

    id: UUID
    organization_id: UUID
    full_name: str
    email: str | None = None
    phone: str | None = None
    location: str | None = None
    current_title: str | None = None
    years_experience: float | None = None
    skills: list[str] = Field(default_factory=list)
    summary: str | None = None
    source: str | None = None
    pipeline_stage: str = "new"
    parse_status: str | None = None
    resume_count: int = 0
    latest_resume_id: UUID | None = None
    confidence_score: float | None = None
    prompt_injection_flagged: bool = False
    created_at: datetime | None = None
    updated_at: datetime | None = None


class CandidateListResponse(BaseModel):
    """Paginated list of candidates scoped to an organization."""

    items: list[CandidateListItem] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 20
    total_pages: int = 0


class CandidateDetailResponse(BaseModel):
    """Full candidate profile with linked resumes, confidence metadata, and zero protected attributes."""

    model_config = ConfigDict(extra="ignore")

    id: UUID
    organization_id: UUID
    full_name: str
    email: str | None = None
    phone: str | None = None
    location: str | None = None
    current_title: str | None = None
    years_experience: float | None = None
    years_experience_evidence: str | None = None
    summary: str | None = None
    source: str | None = None
    pipeline_stage: str = "new"
    skills: list[str] = Field(default_factory=list)
    education: list[ParsedEducationItem] = Field(default_factory=list)
    work_history: list[ParsedWorkExperienceItem] = Field(default_factory=list)
    projects: list[ParsedProjectItem] = Field(default_factory=list)
    certifications: list[ParsedCertificationItem] = Field(default_factory=list)
    linkedin_url: str | None = None
    github_url: str | None = None
    portfolio_url: str | None = None
    field_confidence: dict[str, FieldConfidence] = Field(default_factory=dict)
    overall_confidence: float | None = None
    extraction_notes: list[str] = Field(default_factory=list)
    uncertainty_notes: list[str] = Field(default_factory=list)
    evidence_snippets: list[str] = Field(default_factory=list)
    prompt_injection_flags: list[str] = Field(default_factory=list)
    resumes: list[CandidateLinkedResume] = Field(default_factory=list)
    created_by: UUID | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class CandidateUpdateRequest(BaseModel):
    """Validated payload for updating a candidate profile (forbids unknown/protected fields)."""

    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=1, max_length=160)
    email: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=60)
    location: str | None = Field(default=None, max_length=160)
    current_title: str | None = Field(default=None, max_length=160)
    years_experience: float | None = Field(default=None, ge=0.0, le=80.0)
    summary: str | None = Field(default=None, max_length=5000)
    pipeline_stage: CandidatePipelineStage | None = None
    skills: list[str] | None = None
    education: list[ParsedEducationItem] | None = None
    work_history: list[ParsedWorkExperienceItem] | None = None
    projects: list[ParsedProjectItem] | None = None
    certifications: list[ParsedCertificationItem] | None = None
    linkedin_url: str | None = Field(default=None, max_length=500)
    github_url: str | None = Field(default=None, max_length=500)
    portfolio_url: str | None = Field(default=None, max_length=500)

    @model_validator(mode="before")
    @classmethod
    def reject_explicit_nulls_for_non_nullable_fields(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data
        non_nullable = (
            "full_name",
            "pipeline_stage",
            "skills",
            "education",
            "work_history",
            "projects",
            "certifications",
        )
        for field_name in non_nullable:
            if field_name in data and data[field_name] is None:
                raise PydanticCustomError(
                    "non_nullable_field",
                    f"{field_name} cannot be set to null",
                )
        return data

    @field_validator("full_name", mode="before")
    @classmethod
    def clean_full_name(cls, value: Any) -> str | None:
        if value is None:
            return None
        cleaned = str(value).strip()
        if not cleaned:
            raise PydanticCustomError(
                "blank_full_name",
                "Candidate full_name cannot be blank",
            )
        return cleaned

    @field_validator("email", mode="before")
    @classmethod
    def clean_email(cls, value: Any) -> str | None:
        cleaned = _strip_optional_str(value)
        if cleaned is None:
            return None
        if not _EMAIL_RE.fullmatch(cleaned):
            raise PydanticCustomError(
                "invalid_email",
                "Invalid email address format",
            )
        return cleaned

    @field_validator("phone", "location", "current_title", "summary", mode="before")
    @classmethod
    def clean_optional_strings(cls, value: Any) -> str | None:
        return _strip_optional_str(value)

    @field_validator("linkedin_url", "github_url", "portfolio_url", mode="before")
    @classmethod
    def clean_urls(cls, value: Any) -> str | None:
        return _validate_http_url(value)

    @field_validator("skills", mode="before")
    @classmethod
    def clean_skills(cls, value: Any) -> list[str] | None:
        if value is None:
            return None
        if not isinstance(value, list):
            raise PydanticCustomError(
                "invalid_skills_type",
                "skills must be a list of strings",
            )
        deduped: list[str] = []
        seen: set[str] = set()
        for item in value:
            cleaned = str(item).strip()
            if cleaned and cleaned.lower() not in seen:
                seen.add(cleaned.lower())
                deduped.append(cleaned)
        return deduped


class CandidateDeleteResponse(BaseModel):
    """Confirmation payload after deleting a candidate and cleaning up associated resumes."""

    deleted: bool = True
    candidate_id: UUID
    organization_id: UUID
    deleted_resumes_count: int = 0


__all__ = [
    "CandidateDeleteResponse",
    "CandidateDetailResponse",
    "CandidateLinkedResume",
    "CandidateListItem",
    "CandidateListResponse",
    "CandidatePipelineStage",
    "CandidateUpdateRequest",
]
