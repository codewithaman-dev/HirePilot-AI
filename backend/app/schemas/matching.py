"""Pydantic v2 schemas for deterministic candidate-to-job matching and rubric breakdowns."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.jobs import JobSummary, ScoringWeights


class EvidenceCitation(BaseModel):
    """Traceable source evidence snippet supporting a rubric evaluation."""

    model_config = ConfigDict(extra="ignore")

    source: str
    snippet: str
    criterion: str


class RubricComponentScore(BaseModel):
    """Single weighted criterion score inside a candidate-job rubric breakdown."""

    model_config = ConfigDict(extra="ignore")

    criterion: str
    weight: float = Field(..., ge=0.0, le=1.0)
    raw_score: float = Field(..., ge=0.0, le=100.0)
    weighted_points: float = Field(..., ge=0.0, le=100.0)
    rationale: str


def _coerce_rubric_breakdown(value: Any) -> list[Any]:
    if value is None:
        return []
    if isinstance(value, list):
        return value
    if isinstance(value, dict):
        if isinstance(value.get("components"), list):
            return value["components"]
        items: list[Any] = []
        for criterion, entry in value.items():
            if isinstance(entry, dict):
                merged = dict(entry)
                merged.setdefault("criterion", str(criterion))
                items.append(merged)
        return items
    return []


class MatchComputationResult(BaseModel):
    """Deterministic scoring output produced by candidate_matching_engine."""

    model_config = ConfigDict(extra="ignore")

    job_id: UUID | None = None
    candidate_id: UUID | None = None
    overall_score: float = Field(..., ge=0.0, le=100.0)
    scoring_version: str = "v1.0"
    model_version: str = "deterministic-rubric-v1.0"
    required_skills_matched: list[str] = Field(default_factory=list)
    missing_required_skills: list[str] = Field(default_factory=list)
    preferred_skills_matched: list[str] = Field(default_factory=list)
    experience_evidence: list[str] = Field(default_factory=list)
    strengths: list[str] = Field(default_factory=list)
    gaps: list[str] = Field(default_factory=list)
    explanation: str
    limitations: str
    evidence_citations: list[EvidenceCitation] = Field(default_factory=list)
    rubric_breakdown: list[RubricComponentScore] = Field(default_factory=list)
    semantic_similarity: float = Field(..., ge=0.0, le=1.0)
    weights_snapshot: ScoringWeights = Field(default_factory=ScoringWeights)


class CandidateMatchItem(BaseModel):
    """Persisted and enriched candidate match record returned by matching APIs."""

    model_config = ConfigDict(extra="ignore")

    id: UUID
    organization_id: UUID
    job_id: UUID
    candidate_id: UUID
    candidate_name: str
    candidate_title: str | None = None
    candidate_email: str | None = None
    candidate_location: str | None = None
    years_experience: float | None = None
    pipeline_stage: str = "new"
    overall_score: float = Field(..., ge=0.0, le=100.0)
    scoring_version: str = "v1.0"
    model_version: str | None = None
    required_skills_matched: list[str] = Field(default_factory=list)
    missing_required_skills: list[str] = Field(default_factory=list)
    preferred_skills_matched: list[str] = Field(default_factory=list)
    experience_evidence: list[str] = Field(default_factory=list)
    strengths: list[str] = Field(default_factory=list)
    gaps: list[str] = Field(default_factory=list)
    explanation: str = ""
    limitations: str = ""
    evidence_citations: list[EvidenceCitation] = Field(default_factory=list)
    rubric_breakdown: list[RubricComponentScore] = Field(default_factory=list)
    semantic_similarity: float | None = Field(default=None, ge=0.0, le=1.0)
    weights_snapshot: ScoringWeights = Field(default_factory=ScoringWeights)
    matched_at: datetime
    created_at: datetime | None = None
    updated_at: datetime | None = None

    @field_validator("rubric_breakdown", mode="before")
    @classmethod
    def normalize_rubric_breakdown(cls, value: Any) -> list[Any]:
        return _coerce_rubric_breakdown(value)

    @field_validator("weights_snapshot", mode="before")
    @classmethod
    def normalize_weights_snapshot(cls, value: Any) -> Any:
        if value is None or value == {}:
            return ScoringWeights()
        return value


class MatchRunRequest(BaseModel):
    """Request body for running or refreshing deterministic candidate matching on a job."""

    model_config = ConfigDict(extra="forbid")

    candidate_ids: list[UUID] | None = None
    weights: ScoringWeights | None = None
    refresh: bool = True


class MatchRunResponse(BaseModel):
    """Response returned after running deterministic matching on a job."""

    job_id: UUID
    scoring_version: str
    model_version: str
    weights_used: ScoringWeights
    matched_count: int
    generated_at: datetime
    matches: list[CandidateMatchItem] = Field(default_factory=list)


class MatchListResponse(BaseModel):
    """Ranked list of persisted candidate matches for a job."""

    job: JobSummary
    matches: list[CandidateMatchItem] = Field(default_factory=list)
    total: int = 0
    scoring_version: str = "v1.0"
    default_weights: ScoringWeights = Field(default_factory=ScoringWeights)


__all__ = [
    "CandidateMatchItem",
    "EvidenceCitation",
    "MatchComputationResult",
    "MatchListResponse",
    "MatchRunRequest",
    "MatchRunResponse",
    "RubricComponentScore",
]
