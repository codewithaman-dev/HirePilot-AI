"""Pydantic v2 schemas for resume text extraction, Gemini parsing, and resume APIs."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


def _strip_optional_str(value: Any) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str):
        value = str(value)
    cleaned = value.strip()
    return cleaned or None


def _coerce_none_to_list(value: Any) -> list[Any]:
    if value is None:
        return []
    if isinstance(value, list):
        return value
    return [value]


class ExtractedResumeText(BaseModel):
    """Structured result of extracting text from an uploaded PDF or DOCX resume."""

    raw_text: str = ""
    char_count: int = Field(default=0, ge=0)
    page_count: int | None = Field(default=None, ge=0)
    extraction_method: Literal["pypdf", "python_docx", "ocr", "none"] = "none"
    is_scanned: bool = False
    ocr_attempted: bool = False
    ocr_status: Literal["not_needed", "succeeded", "unavailable", "failed"] = "not_needed"
    warnings: list[str] = Field(default_factory=list)
    error_code: str | None = None
    error_message: str | None = None
    prompt_injection_flags: list[str] = Field(default_factory=list)


class ParsedEducationItem(BaseModel):
    """Structured education entry extracted from a resume."""

    model_config = ConfigDict(extra="ignore")

    institution: str | None = None
    degree: str | None = None
    field_of_study: str | None = None
    start_date: str | None = None
    end_date: str | None = None
    gpa: str | None = None
    location: str | None = None
    highlights: list[str] = Field(default_factory=list)

    @field_validator(
        "institution",
        "degree",
        "field_of_study",
        "start_date",
        "end_date",
        "gpa",
        "location",
        mode="before",
    )
    @classmethod
    def clean_strings(cls, value: Any) -> str | None:
        return _strip_optional_str(value)

    @field_validator("highlights", mode="before")
    @classmethod
    def clean_highlights(cls, value: Any) -> list[str]:
        items = _coerce_none_to_list(value)
        return [str(item).strip() for item in items if item is not None and str(item).strip()]


class ParsedWorkExperienceItem(BaseModel):
    """Structured work experience entry extracted from a resume."""

    model_config = ConfigDict(extra="ignore")

    company: str | None = None
    title: str | None = None
    location: str | None = None
    start_date: str | None = None
    end_date: str | None = None
    is_current: bool = False
    duration_months: int | None = Field(default=None, ge=0)
    summary: str | None = None
    highlights: list[str] = Field(default_factory=list)

    @field_validator(
        "company",
        "title",
        "location",
        "start_date",
        "end_date",
        "summary",
        mode="before",
    )
    @classmethod
    def clean_strings(cls, value: Any) -> str | None:
        return _strip_optional_str(value)

    @field_validator("is_current", mode="before")
    @classmethod
    def coerce_is_current(cls, value: Any) -> bool:
        if value is None:
            return False
        if isinstance(value, bool):
            return value
        if isinstance(value, str):
            return value.strip().lower() in {"true", "1", "yes", "current", "present"}
        return bool(value)

    @field_validator("duration_months", mode="before")
    @classmethod
    def coerce_duration_months(cls, value: Any) -> int | None:
        if value is None or value == "":
            return None
        try:
            numeric = float(value)
        except (TypeError, ValueError):
            return None
        if numeric < 0 or numeric > 960:
            return None
        return int(round(numeric))

    @field_validator("highlights", mode="before")
    @classmethod
    def clean_highlights(cls, value: Any) -> list[str]:
        items = _coerce_none_to_list(value)
        return [str(item).strip() for item in items if item is not None and str(item).strip()]


class ParsedProjectItem(BaseModel):
    """Structured project entry extracted from a resume."""

    model_config = ConfigDict(extra="ignore")

    name: str | None = None
    role: str | None = None
    description: str | None = None
    technologies: list[str] = Field(default_factory=list)
    url: str | None = None
    start_date: str | None = None
    end_date: str | None = None

    @field_validator("name", "role", "description", "url", "start_date", "end_date", mode="before")
    @classmethod
    def clean_strings(cls, value: Any) -> str | None:
        return _strip_optional_str(value)

    @field_validator("technologies", mode="before")
    @classmethod
    def clean_technologies(cls, value: Any) -> list[str]:
        items = _coerce_none_to_list(value)
        return [str(item).strip() for item in items if item is not None and str(item).strip()]


class ParsedCertificationItem(BaseModel):
    """Structured certification entry extracted from a resume."""

    model_config = ConfigDict(extra="ignore")

    name: str | None = None
    issuer: str | None = None
    issue_date: str | None = None
    expiry_date: str | None = None
    credential_id: str | None = None
    credential_url: str | None = None

    @field_validator(
        "name",
        "issuer",
        "issue_date",
        "expiry_date",
        "credential_id",
        "credential_url",
        mode="before",
    )
    @classmethod
    def clean_strings(cls, value: Any) -> str | None:
        return _strip_optional_str(value)


class FieldConfidence(BaseModel):
    """Confidence score and verification status for an extracted field."""

    model_config = ConfigDict(extra="ignore")

    score: float = Field(default=0.0, ge=0.0, le=1.0)
    status: Literal["verified", "uncertain", "missing"]
    note: str | None = None

    @field_validator("score", mode="before")
    @classmethod
    def coerce_score(cls, value: Any) -> float:
        if value is None or value == "":
            return 0.0
        try:
            numeric = float(value)
        except (TypeError, ValueError):
            return 0.0
        return max(0.0, min(1.0, numeric))

    @field_validator("note", mode="before")
    @classmethod
    def clean_note(cls, value: Any) -> str | None:
        return _strip_optional_str(value)


class ParsedResumeData(BaseModel):
    """Structured candidate resume profile parsed by Gemini with confidence and evidence."""

    model_config = ConfigDict(extra="ignore")

    full_name: str | None = None
    email: str | None = None
    phone: str | None = None
    location: str | None = None
    current_title: str | None = None
    summary: str | None = None
    skills: list[str] = Field(default_factory=list)
    education: list[ParsedEducationItem] = Field(default_factory=list)
    work_experience: list[ParsedWorkExperienceItem] = Field(default_factory=list)
    projects: list[ParsedProjectItem] = Field(default_factory=list)
    certifications: list[ParsedCertificationItem] = Field(default_factory=list)
    years_experience: float | None = Field(default=None, ge=0.0, le=80.0)
    years_experience_evidence: str | None = None
    portfolio_url: str | None = None
    linkedin_url: str | None = None
    github_url: str | None = None
    field_confidence: dict[str, FieldConfidence] = Field(default_factory=dict)
    overall_confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    uncertainty_notes: list[str] = Field(default_factory=list)
    evidence_snippets: list[str] = Field(default_factory=list)

    @field_validator(
        "full_name",
        "email",
        "phone",
        "location",
        "current_title",
        "summary",
        "years_experience_evidence",
        "portfolio_url",
        "linkedin_url",
        "github_url",
        mode="before",
    )
    @classmethod
    def clean_optional_strings(cls, value: Any) -> str | None:
        return _strip_optional_str(value)

    @field_validator("skills", "uncertainty_notes", "evidence_snippets", mode="before")
    @classmethod
    def clean_string_lists(cls, value: Any) -> list[str]:
        items = _coerce_none_to_list(value)
        cleaned: list[str] = []
        seen: set[str] = set()
        for item in items:
            if item is None:
                continue
            text = str(item).strip()
            if text and text not in seen:
                seen.add(text)
                cleaned.append(text)
        return cleaned

    @field_validator(
        "education",
        "work_experience",
        "projects",
        "certifications",
        mode="before",
    )
    @classmethod
    def coerce_object_lists(cls, value: Any) -> list[Any]:
        if value is None:
            return []
        if isinstance(value, list):
            return value
        return []

    @field_validator("field_confidence", mode="before")
    @classmethod
    def coerce_field_confidence(cls, value: Any) -> dict[str, Any]:
        if value is None or not isinstance(value, dict):
            return {}
        return value

    @field_validator("years_experience", mode="before")
    @classmethod
    def coerce_years_experience(cls, value: Any) -> float | None:
        if value is None or value == "":
            return None
        numeric: float | None = None
        if isinstance(value, (int, float)):
            numeric = float(value)
        elif isinstance(value, str):
            try:
                numeric = float(value.strip())
            except ValueError:
                return None
        if numeric is None or numeric < 0.0 or numeric > 80.0:
            return None
        return numeric

    @field_validator("overall_confidence", mode="before")
    @classmethod
    def coerce_overall_confidence(cls, value: Any) -> float:
        if value is None or value == "":
            return 0.0
        try:
            numeric = float(value)
        except (TypeError, ValueError):
            return 0.0
        return max(0.0, min(1.0, numeric))


class DuplicateCheckMatch(BaseModel):
    """Existing resume in the same organization matching the uploaded SHA-256 hash."""

    resume_id: UUID
    candidate_id: UUID | None = None
    file_name: str
    sha256_hash: str
    parse_status: str
    created_at: datetime | None = None


class ResumeSummary(BaseModel):
    """Resume record summary returned by resume listing and upload endpoints."""

    id: UUID
    organization_id: UUID
    candidate_id: UUID | None = None
    candidate_name: str | None = None
    file_name: str
    mime_type: str
    file_size_bytes: int
    sha256_hash: str | None = None
    storage_bucket: str = "resumes"
    storage_path: str
    parse_status: Literal["pending", "processing", "parsed", "failed"] = "pending"
    extraction_method: Literal["pypdf", "python_docx", "ocr", "none"] | str | None = None
    is_scanned: bool = False
    ocr_attempted: bool = False
    ocr_status: Literal["not_needed", "succeeded", "unavailable", "failed"] | str | None = None
    page_count: int | None = None
    char_count: int | None = None
    confidence_score: float | None = None
    error_code: str | None = None
    error_message: str | None = None
    prompt_injection_flags: list[str] = Field(default_factory=list)
    retry_count: int = 0
    processing_started_at: datetime | None = None
    processing_completed_at: datetime | None = None
    uploaded_by: UUID | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class ResumeListResponse(BaseModel):
    """Paginated list of resumes scoped to an organization."""

    items: list[ResumeSummary] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 20
    total_pages: int = 0


class ResumeUploadItemResult(BaseModel):
    """Per-file outcome for a multipart resume upload request."""

    file_name: str
    status: Literal["parsed", "failed", "duplicate", "processing"]
    resume: ResumeSummary | None = None
    candidate_id: UUID | None = None
    duplicate_match: DuplicateCheckMatch | None = None
    error_code: str | None = None
    error_message: str | None = None
    warnings: list[str] = Field(default_factory=list)


class ResumeUploadResponse(BaseModel):
    """Aggregate response for a batch resume upload request."""

    results: list[ResumeUploadItemResult] = Field(default_factory=list)
    total_files: int = 0
    parsed_count: int = 0
    duplicate_count: int = 0
    failed_count: int = 0


class ResumeSignedUrlResponse(BaseModel):
    """Short-lived signed URL response for secure private resume preview/download."""

    resume_id: UUID
    file_name: str
    mime_type: str
    signed_url: str
    expires_in: int = 300
    expires_at: datetime | None = None


class ResumeDeleteResponse(BaseModel):
    """Confirmation payload after deleting a resume."""

    deleted: bool = True
    resume_id: UUID
    organization_id: UUID


__all__ = [
    "DuplicateCheckMatch",
    "ExtractedResumeText",
    "FieldConfidence",
    "ParsedCertificationItem",
    "ParsedEducationItem",
    "ParsedProjectItem",
    "ParsedResumeData",
    "ParsedWorkExperienceItem",
    "ResumeDeleteResponse",
    "ResumeListResponse",
    "ResumeSignedUrlResponse",
    "ResumeSummary",
    "ResumeUploadItemResult",
    "ResumeUploadResponse",
]
