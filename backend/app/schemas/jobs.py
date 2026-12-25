"""Pydantic v2 schemas for jobs, AI job description analysis, and scoring weights."""

from __future__ import annotations

from datetime import datetime
import math
import re
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from pydantic_core import PydanticCustomError

JobStatusLiteral = Literal["draft", "open", "paused", "closed", "archived"]

_WEIGHT_FIELDS: tuple[str, ...] = (
    "required_skills",
    "relevant_experience",
    "project_evidence",
    "education",
    "preferred_skills",
    "semantic_similarity",
)


def _strip_optional_str(value: Any) -> str | None:
    if value is None:
        return None
    cleaned = str(value).strip()
    return cleaned or None


def _clean_string_list(value: Any, *, dedupe: bool = True) -> list[str]:
    if value is None:
        return []
    items = [value] if isinstance(value, str) else list(value)
    cleaned_items: list[str] = []
    seen: set[str] = set()
    for item in items:
        if item is None:
            continue
        text = str(item).strip()
        if not text:
            continue
        if dedupe:
            lowered = text.lower()
            if lowered in seen:
                continue
            seen.add(lowered)
        cleaned_items.append(text)
    return cleaned_items


def normalize_job_status(value: Any) -> Any:
    """Normalize job status strings, mapping UI/legacy 'active' alias to 'open'."""
    if value is None or not isinstance(value, str):
        return value
    cleaned = value.strip().lower()
    if cleaned == "active":
        return "open"
    return cleaned


_SKILL_CANONICAL_ALIASES: dict[str, str] = {
    "postgres": "postgresql",
    "postgresql": "postgresql",
    "k8s": "kubernetes",
    "kubernetes": "kubernetes",
    "node": "node.js",
    "nodejs": "node.js",
    "node.js": "node.js",
    "ts": "typescript",
    "typescript": "typescript",
    "js": "javascript",
    "javascript": "javascript",
    "py": "python",
    "python": "python",
    "tf": "terraform",
    "terraform": "terraform",
    "gcp": "google cloud",
    "google cloud platform": "google cloud",
    "aws": "amazon web services",
    "reactjs": "react",
    "react.js": "react",
    "nextjs": "next.js",
    "next.js": "next.js",
    "golang": "go",
}


def _canonical_skill_key(skill: str) -> str:
    cleaned = re.sub(r"\s+", " ", skill.strip().lower())
    return _SKILL_CANONICAL_ALIASES.get(cleaned, cleaned)


_EMPLOYMENT_TYPE_MAP: dict[str, str] = {
    "full-time": "Full-time",
    "fulltime": "Full-time",
    "part-time": "Part-time",
    "parttime": "Part-time",
    "contract": "Contract",
    "contractor": "Contract",
    "internship": "Internship",
    "intern": "Internship",
    "temporary": "Temporary",
    "temp": "Temporary",
}


def normalize_employment_type(value: Any) -> Any:
    """Normalize common employment_type casing/separator variants cleanly."""
    cleaned = _strip_optional_str(value)
    if cleaned is None:
        return None
    slug = re.sub(r"[\s_]+", "-", cleaned.lower())
    return _EMPLOYMENT_TYPE_MAP.get(slug, cleaned)


class ScoringWeights(BaseModel):
    """Normalized 6-factor rubric weights summing to 1.0."""

    model_config = ConfigDict(extra="ignore")

    required_skills: float = Field(default=0.35, ge=0.0)
    relevant_experience: float = Field(default=0.25, ge=0.0)
    project_evidence: float = Field(default=0.15, ge=0.0)
    education: float = Field(default=0.10, ge=0.0)
    preferred_skills: float = Field(default=0.10, ge=0.0)
    semantic_similarity: float = Field(default=0.05, ge=0.0)

    @model_validator(mode="after")
    def normalize_weights(self) -> ScoringWeights:
        raw_values = {name: float(getattr(self, name)) for name in _WEIGHT_FIELDS}
        for name, val in raw_values.items():
            if not math.isfinite(val) or val < 0.0:
                raise PydanticCustomError(
                    "invalid_weight",
                    f"Weight '{name}' must be a finite number >= 0",
                )

        total = sum(raw_values.values())
        if not math.isfinite(total) or total <= 0.0:
            raise PydanticCustomError(
                "invalid_weight_sum",
                "Sum of scoring weights must be greater than 0",
            )

        normalized = {name: round(val / total, 6) for name, val in raw_values.items()}
        residual = round(1.0 - sum(normalized.values()), 6)
        if residual != 0.0:
            anchor = max(_WEIGHT_FIELDS, key=lambda name: normalized[name])
            normalized[anchor] = round(normalized[anchor] + residual, 6)

        for name, val in normalized.items():
            object.__setattr__(self, name, val)
        return self


class AnalyzedJobRequirements(BaseModel):
    """Structured job requirements extracted by Gemini from a raw job description."""

    model_config = ConfigDict(extra="ignore")

    title: str | None = None
    department: str | None = None
    location: str | None = None
    employment_type: str | None = None
    required_skills: list[str] = Field(default_factory=list)
    preferred_skills: list[str] = Field(default_factory=list)
    minimum_experience: float | None = Field(default=None, ge=0.0, le=60.0)
    education_requirements: list[str] = Field(default_factory=list)
    responsibilities: list[str] = Field(default_factory=list)
    summary_notes: list[str] = Field(default_factory=list)
    model_version: str | None = None

    @field_validator("title", "department", "location", "model_version", mode="before")
    @classmethod
    def clean_strings(cls, value: Any) -> str | None:
        return _strip_optional_str(value)

    @field_validator("employment_type", mode="before")
    @classmethod
    def normalize_emp_type(cls, value: Any) -> str | None:
        return normalize_employment_type(value)

    @field_validator(
        "required_skills",
        "preferred_skills",
        "education_requirements",
        "responsibilities",
        "summary_notes",
        mode="before",
    )
    @classmethod
    def clean_lists(cls, value: Any) -> list[str]:
        return _clean_string_list(value, dedupe=True)

    @field_validator("minimum_experience", mode="before")
    @classmethod
    def coerce_min_exp(cls, value: Any) -> float | None:
        if value is None or value == "":
            return None
        try:
            numeric = float(value)
        except (TypeError, ValueError):
            return None
        if not math.isfinite(numeric) or numeric < 0.0 or numeric > 60.0:
            return None
        return round(numeric, 1)

    @model_validator(mode="after")
    def separate_required_and_preferred(self) -> AnalyzedJobRequirements:
        required_keys = {_canonical_skill_key(skill) for skill in self.required_skills}
        filtered_preferred = [
            skill
            for skill in self.preferred_skills
            if _canonical_skill_key(skill) not in required_keys
        ]
        if len(filtered_preferred) != len(self.preferred_skills):
            self.preferred_skills = filtered_preferred
        return self


class JobAnalyzeRequest(BaseModel):
    """Input payload for AI-assisted job description analysis."""

    model_config = ConfigDict(extra="forbid")

    description_text: str = Field(..., min_length=20, max_length=50000)
    title: str | None = Field(default=None, max_length=200)

    @field_validator("description_text", mode="before")
    @classmethod
    def clean_description(cls, value: Any) -> str:
        if value is None:
            raise PydanticCustomError("blank_description", "description_text is required")
        cleaned = str(value).strip()
        if not cleaned:
            raise PydanticCustomError("blank_description", "description_text cannot be blank")
        if len(cleaned) < 20:
            raise PydanticCustomError(
                "description_too_short",
                "Job description must be at least 20 characters",
            )
        return cleaned

    @field_validator("title", mode="before")
    @classmethod
    def clean_title(cls, value: Any) -> str | None:
        return _strip_optional_str(value)


class JobCreateRequest(BaseModel):
    """Validated payload for creating a job requisition."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=1, max_length=200)
    department: str | None = Field(default=None, max_length=120)
    location: str | None = Field(default=None, max_length=160)
    employment_type: str | None = Field(default=None, max_length=80)
    description_text: str = Field(..., min_length=1, max_length=50000)
    status: JobStatusLiteral = "draft"
    required_skills: list[str] = Field(default_factory=list)
    preferred_skills: list[str] = Field(default_factory=list)
    minimum_experience: float | None = Field(default=None, ge=0.0, le=60.0)
    education_requirements: list[str] = Field(default_factory=list)
    responsibilities: list[str] = Field(default_factory=list)
    scoring_weights: ScoringWeights = Field(default_factory=ScoringWeights)
    requirements_json: dict[str, Any] = Field(default_factory=dict)
    rubric_json: dict[str, Any] = Field(default_factory=dict)
    ai_analyzed_at: datetime | None = None

    @field_validator("title", "description_text", mode="before")
    @classmethod
    def clean_required_text(cls, value: Any) -> str:
        cleaned = _strip_optional_str(value)
        if not cleaned:
            raise PydanticCustomError("blank_required_text", "Field cannot be blank")
        return cleaned

    @field_validator("department", "location", mode="before")
    @classmethod
    def clean_optional_strings(cls, value: Any) -> str | None:
        return _strip_optional_str(value)

    @field_validator("employment_type", mode="before")
    @classmethod
    def normalize_emp_type(cls, value: Any) -> str | None:
        return normalize_employment_type(value)

    @field_validator("status", mode="before")
    @classmethod
    def normalize_status(cls, value: Any) -> Any:
        return normalize_job_status(value)

    @field_validator(
        "required_skills",
        "preferred_skills",
        "education_requirements",
        "responsibilities",
        mode="before",
    )
    @classmethod
    def clean_lists(cls, value: Any) -> list[str]:
        return _clean_string_list(value, dedupe=True)

    @model_validator(mode="after")
    def separate_skills(self) -> JobCreateRequest:
        required_keys = {_canonical_skill_key(skill) for skill in self.required_skills}
        self.preferred_skills = [
            skill for skill in self.preferred_skills if _canonical_skill_key(skill) not in required_keys
        ]
        return self


class JobUpdateRequest(BaseModel):
    """Validated payload for updating a job requisition (forbids unknown fields)."""

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1, max_length=200)
    department: str | None = Field(default=None, max_length=120)
    location: str | None = Field(default=None, max_length=160)
    employment_type: str | None = Field(default=None, max_length=80)
    description_text: str | None = Field(default=None, min_length=1, max_length=50000)
    status: JobStatusLiteral | None = None
    required_skills: list[str] | None = None
    preferred_skills: list[str] | None = None
    minimum_experience: float | None = Field(default=None, ge=0.0, le=60.0)
    education_requirements: list[str] | None = None
    responsibilities: list[str] | None = None
    scoring_weights: ScoringWeights | None = None
    requirements_json: dict[str, Any] | None = None
    rubric_json: dict[str, Any] | None = None
    ai_analyzed_at: datetime | None = None

    @model_validator(mode="before")
    @classmethod
    def reject_explicit_nulls_for_non_nullable_fields(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data
        non_nullable = (
            "title",
            "description_text",
            "status",
            "required_skills",
            "preferred_skills",
            "education_requirements",
            "responsibilities",
            "scoring_weights",
            "requirements_json",
            "rubric_json",
        )
        for field_name in non_nullable:
            if field_name in data and data[field_name] is None:
                raise PydanticCustomError(
                    "non_nullable_field",
                    f"{field_name} cannot be set to null",
                )
        return data

    @field_validator("title", "description_text", mode="before")
    @classmethod
    def clean_non_blank_strings(cls, value: Any) -> str | None:
        if value is None:
            return None
        cleaned = str(value).strip()
        if not cleaned:
            raise PydanticCustomError("blank_field", "Field cannot be blank")
        return cleaned

    @field_validator("department", "location", mode="before")
    @classmethod
    def clean_optional_strings(cls, value: Any) -> str | None:
        return _strip_optional_str(value)

    @field_validator("employment_type", mode="before")
    @classmethod
    def normalize_emp_type(cls, value: Any) -> str | None:
        return normalize_employment_type(value)

    @field_validator("status", mode="before")
    @classmethod
    def normalize_status(cls, value: Any) -> Any:
        return normalize_job_status(value)

    @field_validator(
        "required_skills",
        "preferred_skills",
        "education_requirements",
        "responsibilities",
        mode="before",
    )
    @classmethod
    def clean_lists(cls, value: Any) -> list[str] | None:
        if value is None:
            return None
        if not isinstance(value, list):
            raise PydanticCustomError("invalid_list_type", "Expected a list of strings")
        return _clean_string_list(value, dedupe=True)

    @model_validator(mode="after")
    def separate_skills(self) -> JobUpdateRequest:
        if self.required_skills is not None and self.preferred_skills is not None:
            required_keys = {_canonical_skill_key(skill) for skill in self.required_skills}
            self.preferred_skills = [
                skill
                for skill in self.preferred_skills
                if _canonical_skill_key(skill) not in required_keys
            ]
        return self


class JobSummary(BaseModel):
    """Organization-scoped job summary for listings and match headers."""

    model_config = ConfigDict(extra="ignore")

    id: UUID
    organization_id: UUID
    title: str
    department: str | None = None
    location: str | None = None
    employment_type: str | None = None
    status: JobStatusLiteral = "draft"
    required_skills: list[str] = Field(default_factory=list)
    preferred_skills: list[str] = Field(default_factory=list)
    minimum_experience: float | None = None
    scoring_weights: ScoringWeights = Field(default_factory=ScoringWeights)
    match_count: int = 0
    ai_analyzed_at: datetime | None = None
    created_by: UUID | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None

    @field_validator("status", mode="before")
    @classmethod
    def normalize_status(cls, value: Any) -> Any:
        return normalize_job_status(value)

    @field_validator("scoring_weights", mode="before")
    @classmethod
    def coerce_empty_weights(cls, value: Any) -> Any:
        if value is None or value == {}:
            return ScoringWeights()
        return value


class JobDetailResponse(JobSummary):
    """Full job requisition detail including description, education, and responsibilities."""

    description_text: str
    education_requirements: list[str] = Field(default_factory=list)
    responsibilities: list[str] = Field(default_factory=list)
    requirements_json: dict[str, Any] = Field(default_factory=dict)
    rubric_json: dict[str, Any] = Field(default_factory=dict)


class JobListResponse(BaseModel):
    """Paginated list of jobs scoped to an organization."""

    items: list[JobSummary] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 20
    total_pages: int = 0


class JobDeleteResponse(BaseModel):
    """Confirmation payload after deleting a job."""

    deleted: bool = True
    job_id: UUID
    organization_id: UUID
    title: str | None = None


__all__ = [
    "AnalyzedJobRequirements",
    "JobAnalyzeRequest",
    "JobCreateRequest",
    "JobDeleteResponse",
    "JobDetailResponse",
    "JobListResponse",
    "JobStatusLiteral",
    "JobSummary",
    "JobUpdateRequest",
    "ScoringWeights",
    "normalize_job_status",
]
