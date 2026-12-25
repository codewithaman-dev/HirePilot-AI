"""Service layer for deterministic candidate-to-job matching, retrieval, and export."""

from __future__ import annotations

import csv
from datetime import datetime, timezone
import io
import json
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status

from app.core.audit import AuditService
from app.core.security import CurrentUser, ensure_organization_access
from app.core.supabase import SupabaseClient
from app.models.entities import ActorType, TableName
from app.schemas.jobs import ScoringWeights
from app.schemas.matching import (
    CandidateMatchItem,
    MatchListResponse,
    MatchRunRequest,
    MatchRunResponse,
)
from app.services.candidate_matching_engine import (
    DEFAULT_WEIGHTS,
    MODEL_VERSION,
    SCORING_VERSION,
    score_candidate_against_job,
)
from app.services.job_service import (
    build_job_summary,
    coerce_float,
    coerce_str_list,
    fetch_job_for_org,
)

_FORMULA_PREFIXES: tuple[str, ...] = ("=", "+", "-", "@", "\t", "\r")


def sanitize_csv_cell(value: Any) -> str:
    """Neutralize potential CSV/spreadsheet formula injection characters."""
    if value is None:
        return ""
    if isinstance(value, list):
        text = "; ".join(str(item) for item in value if item is not None)
    else:
        text = str(value)
    if not text:
        return ""
    stripped = text.lstrip()
    if text[0] in _FORMULA_PREFIXES or (stripped and stripped[0] in _FORMULA_PREFIXES):
        return f"'{text}"
    return text


def _resolve_job_weights(job: dict[str, Any], override: ScoringWeights | None) -> ScoringWeights:
    if override is not None:
        return override
    raw_weights = job.get("scoring_weights")
    if isinstance(raw_weights, dict) and raw_weights:
        try:
            return ScoringWeights.model_validate(raw_weights)
        except Exception:
            return DEFAULT_WEIGHTS
    return DEFAULT_WEIGHTS


def _select_latest_resume_by_candidate(
    resume_rows: list[dict[str, Any]],
) -> dict[str, dict[str, Any]]:
    """Select the best/latest resume per candidate (preferring newest row with raw_text)."""
    best_by_candidate: dict[str, dict[str, Any]] = {}
    for row in resume_rows:
        cid = row.get("candidate_id")
        if not cid:
            continue
        cid_str = str(cid)
        existing = best_by_candidate.get(cid_str)
        if existing is None:
            best_by_candidate[cid_str] = row
        elif not str(existing.get("raw_text") or "").strip() and str(row.get("raw_text") or "").strip():
            best_by_candidate[cid_str] = row
    return best_by_candidate


def _build_match_item(
    row: dict[str, Any],
    candidate: dict[str, Any] | None,
) -> CandidateMatchItem:
    cand = candidate or {}
    matched_at = row.get("matched_at") or row.get("updated_at") or row.get("created_at") or datetime.now(timezone.utc)
    return CandidateMatchItem(
        id=UUID(str(row["id"])),
        organization_id=UUID(str(row["organization_id"])),
        job_id=UUID(str(row["job_id"])),
        candidate_id=UUID(str(row["candidate_id"])),
        candidate_name=str(cand.get("full_name") or "Unknown Candidate"),
        candidate_title=cand.get("current_title"),
        candidate_email=cand.get("email"),
        candidate_location=cand.get("location"),
        years_experience=coerce_float(cand.get("years_experience")),
        pipeline_stage=str(cand.get("pipeline_stage") or "new"),
        overall_score=float(row.get("overall_score") or 0.0),
        scoring_version=str(row.get("scoring_version") or SCORING_VERSION),
        model_version=row.get("model_version"),
        required_skills_matched=coerce_str_list(row.get("required_skills_matched")),
        missing_required_skills=coerce_str_list(row.get("missing_required_skills")),
        preferred_skills_matched=coerce_str_list(row.get("preferred_skills_matched")),
        experience_evidence=coerce_str_list(row.get("experience_evidence")),
        strengths=coerce_str_list(row.get("strengths")),
        gaps=coerce_str_list(row.get("gaps")),
        explanation=str(row.get("explanation") or ""),
        limitations=str(row.get("limitations") or ""),
        evidence_citations=row.get("evidence_citations") or [],
        rubric_breakdown=row.get("rubric_breakdown") or [],
        semantic_similarity=coerce_float(row.get("semantic_similarity")),
        weights_snapshot=row.get("weights_snapshot") or {},
        matched_at=matched_at,
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
    )


def _matched_at_sort_key(matched_at: datetime) -> float:
    if matched_at.tzinfo is None:
        return matched_at.replace(tzinfo=timezone.utc).timestamp()
    return matched_at.astimezone(timezone.utc).timestamp()


def _sort_match_items(
    items: list[CandidateMatchItem],
    *,
    sort_by: str = "overall_score",
    sort_order: str = "desc",
) -> list[CandidateMatchItem]:
    reverse = sort_order == "desc"
    if sort_by == "matched_at":
        return sorted(
            items,
            key=lambda item: (_matched_at_sort_key(item.matched_at), item.overall_score),
            reverse=reverse,
        )
    return sorted(
        items,
        key=lambda item: (item.overall_score, _matched_at_sort_key(item.matched_at)),
        reverse=reverse,
    )


class MatchingService:
    """Organization-scoped deterministic candidate matching, querying, and safe export."""

    def __init__(self, supabase: SupabaseClient, audit: AuditService) -> None:
        self.supabase = supabase
        self.audit = audit

    async def run_job_matching(
        self,
        current_user: CurrentUser,
        job_id: UUID,
        payload: MatchRunRequest,
    ) -> MatchRunResponse:
        job = await fetch_job_for_org(self.supabase, current_user, job_id)
        org_id = UUID(str(job["organization_id"]))
        weights_used = _resolve_job_weights(job, payload.weights)
        generated_at = datetime.now(timezone.utc)

        candidates = await self.supabase.select_all(
            TableName.CANDIDATES.value,
            select="*",
            filters={"organization_id": f"eq.{org_id}"},
            order="created_at.desc",
            use_service_role=True,
        )
        if payload.candidate_ids is not None:
            requested_ids = {str(cid) for cid in payload.candidate_ids}
            candidates = [c for c in candidates if str(c.get("id")) in requested_ids]

        candidates_by_id = {str(c["id"]): c for c in candidates}

        existing_rows: list[dict[str, Any]] = []
        existing_by_candidate: dict[str, dict[str, Any]] = {}
        if not payload.refresh:
            existing_rows = await self.supabase.select_all(
                TableName.CANDIDATE_JOB_MATCHES.value,
                select="*",
                filters={
                    "organization_id": f"eq.{org_id}",
                    "job_id": f"eq.{job_id}",
                },
                use_service_role=True,
            )
            existing_by_candidate = {str(r["candidate_id"]): r for r in existing_rows}

        resumes = await self.supabase.select_all(
            TableName.RESUMES.value,
            select="id,candidate_id,raw_text,parse_status,created_at",
            filters={"organization_id": f"eq.{org_id}"},
            order="created_at.desc",
            use_service_role=True,
        )
        latest_resumes = _select_latest_resume_by_candidate(resumes)

        upsert_payloads: list[dict[str, Any]] = []
        weights_dict = weights_used.model_dump(mode="json")
        for cand in candidates:
            cid_str = str(cand["id"])
            existing_row = existing_by_candidate.get(cid_str)
            if not payload.refresh and existing_row is not None:
                existing_weights = existing_row.get("weights_snapshot")
                try:
                    normalized_existing = (
                        ScoringWeights.model_validate(existing_weights).model_dump(mode="json")
                        if isinstance(existing_weights, dict) and existing_weights
                        else None
                    )
                except Exception:
                    normalized_existing = None
                if normalized_existing == weights_dict and payload.weights is None:
                    continue
                if normalized_existing == weights_dict:
                    continue

            resume = latest_resumes.get(cid_str)
            resume_text = str(resume.get("raw_text") or "") if resume else ""
            resume_id = resume.get("id") if resume else None

            computed = score_candidate_against_job(
                job,
                cand,
                resume_text=resume_text,
                resume_id=resume_id,
                weights=weights_used,
            )
            upsert_payloads.append(
                {
                    "organization_id": str(org_id),
                    "job_id": str(job_id),
                    "candidate_id": cid_str,
                    "overall_score": computed.overall_score,
                    "scoring_version": computed.scoring_version,
                    "model_version": computed.model_version,
                    "required_skills_matched": computed.required_skills_matched,
                    "missing_required_skills": computed.missing_required_skills,
                    "preferred_skills_matched": computed.preferred_skills_matched,
                    "experience_evidence": computed.experience_evidence,
                    "strengths": computed.strengths,
                    "gaps": computed.gaps,
                    "explanation": computed.explanation,
                    "limitations": computed.limitations,
                    "evidence_citations": [
                        c.model_dump(mode="json") for c in computed.evidence_citations
                    ],
                    "rubric_breakdown": [
                        r.model_dump(mode="json") for r in computed.rubric_breakdown
                    ],
                    "semantic_similarity": computed.semantic_similarity,
                    "weights_snapshot": computed.weights_snapshot.model_dump(mode="json"),
                    "matched_at": generated_at.isoformat(),
                    "created_by": str(current_user.user_id),
                }
            )

        persisted_rows: list[dict[str, Any]] = []
        if upsert_payloads:
            persisted_rows = await self.supabase.upsert(
                TableName.CANDIDATE_JOB_MATCHES.value,
                upsert_payloads,
                on_conflict="organization_id,job_id,candidate_id",
                returning=True,
                use_service_role=True,
            )

        if not payload.refresh and existing_rows:
            persisted_by_cand = {str(r["candidate_id"]): r for r in persisted_rows}
            combined_rows = [
                persisted_by_cand.get(cid, row)
                for cid, row in existing_by_candidate.items()
                if payload.candidate_ids is None or cid in candidates_by_id
            ]
            for cid, row in persisted_by_cand.items():
                if cid not in existing_by_candidate:
                    combined_rows.append(row)
            persisted_rows = combined_rows

        items = [
            _build_match_item(row, candidates_by_id.get(str(row["candidate_id"])))
            for row in persisted_rows
        ]
        sorted_items = _sort_match_items(items, sort_by="overall_score", sort_order="desc")

        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="matching.run",
            entity_type="job",
            entity_id=job_id,
            details={
                "matched_count": len(sorted_items),
                "newly_scored_count": len(upsert_payloads),
                "scoring_version": SCORING_VERSION,
                "model_version": MODEL_VERSION,
                "refresh": payload.refresh,
            },
        )

        return MatchRunResponse(
            job_id=job_id,
            scoring_version=SCORING_VERSION,
            model_version=MODEL_VERSION,
            weights_used=weights_used,
            matched_count=len(sorted_items),
            generated_at=generated_at,
            matches=sorted_items,
        )

    async def list_job_matches(
        self,
        current_user: CurrentUser,
        job_id: UUID,
        *,
        min_score: float | None = None,
        skill: str | None = None,
        search: str | None = None,
        sort_by: str = "overall_score",
        sort_order: str = "desc",
    ) -> MatchListResponse:
        job = await fetch_job_for_org(self.supabase, current_user, job_id)
        org_id = UUID(str(job["organization_id"]))

        match_rows = await self.supabase.select_all(
            TableName.CANDIDATE_JOB_MATCHES.value,
            select="*",
            filters={
                "organization_id": f"eq.{org_id}",
                "job_id": f"eq.{job_id}",
            },
            order="overall_score.desc",
            use_service_role=True,
        )
        candidate_rows = await self.supabase.select_all(
            TableName.CANDIDATES.value,
            select="id,full_name,email,current_title,location,years_experience,pipeline_stage,skills",
            filters={"organization_id": f"eq.{org_id}"},
            use_service_role=True,
        )
        candidates_by_id = {str(c["id"]): c for c in candidate_rows}

        skill_q = skill.strip().lower() if skill and skill.strip() else None
        search_q = search.strip().lower() if search and search.strip() else None

        filtered: list[CandidateMatchItem] = []
        for row in match_rows:
            cand = candidates_by_id.get(str(row["candidate_id"]))
            item = _build_match_item(row, cand)

            if min_score is not None and item.overall_score < min_score:
                continue

            if skill_q:
                cand_skills = coerce_str_list(cand.get("skills")) if cand else []
                searchable_skills = (
                    item.required_skills_matched
                    + item.preferred_skills_matched
                    + cand_skills
                )
                if not any(skill_q in s.lower() for s in searchable_skills):
                    continue

            if search_q:
                haystack = " ".join(
                    [
                        item.candidate_name,
                        item.candidate_title or "",
                        item.candidate_email or "",
                        item.candidate_location or "",
                        item.explanation,
                        *item.required_skills_matched,
                        *item.preferred_skills_matched,
                    ]
                ).lower()
                if search_q not in haystack:
                    continue

            filtered.append(item)

        sorted_items = _sort_match_items(filtered, sort_by=sort_by, sort_order=sort_order)
        job_summary = build_job_summary(job, match_count=len(match_rows))
        return MatchListResponse(
            job=job_summary,
            matches=sorted_items,
            total=len(sorted_items),
            scoring_version=SCORING_VERSION,
            default_weights=_resolve_job_weights(job, None),
        )

    async def export_job_matches(
        self,
        current_user: CurrentUser,
        job_id: UUID,
        *,
        export_format: str = "csv",
        min_score: float | None = None,
        skill: str | None = None,
        search: str | None = None,
        sort_by: str = "overall_score",
        sort_order: str = "desc",
    ) -> tuple[str, str, str]:
        """Return (content, media_type, filename) for CSV or JSON match export."""
        match_list = await self.list_job_matches(
            current_user,
            job_id,
            min_score=min_score,
            skill=skill,
            search=search,
            sort_by=sort_by,
            sort_order=sort_order,
        )

        if export_format == "json":
            payload = {
                "job": match_list.job.model_dump(mode="json"),
                "scoring_version": match_list.scoring_version,
                "total": match_list.total,
                "exported_at": datetime.now(timezone.utc).isoformat(),
                "matches": [m.model_dump(mode="json") for m in match_list.matches],
            }
            return (
                json.dumps(payload, indent=2),
                "application/json; charset=utf-8",
                f"job-{job_id}-matches.json",
            )

        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(
            [
                "match_id",
                "candidate_id",
                "candidate_name",
                "candidate_title",
                "candidate_email",
                "candidate_location",
                "years_experience",
                "pipeline_stage",
                "overall_score",
                "scoring_version",
                "required_skills_matched",
                "missing_required_skills",
                "preferred_skills_matched",
                "strengths",
                "gaps",
                "explanation",
                "limitations",
                "matched_at",
            ]
        )
        for item in match_list.matches:
            writer.writerow(
                [
                    sanitize_csv_cell(str(item.id)),
                    sanitize_csv_cell(str(item.candidate_id)),
                    sanitize_csv_cell(item.candidate_name),
                    sanitize_csv_cell(item.candidate_title),
                    sanitize_csv_cell(item.candidate_email),
                    sanitize_csv_cell(item.candidate_location),
                    sanitize_csv_cell(item.years_experience),
                    sanitize_csv_cell(item.pipeline_stage),
                    sanitize_csv_cell(item.overall_score),
                    sanitize_csv_cell(item.scoring_version),
                    sanitize_csv_cell(item.required_skills_matched),
                    sanitize_csv_cell(item.missing_required_skills),
                    sanitize_csv_cell(item.preferred_skills_matched),
                    sanitize_csv_cell(item.strengths),
                    sanitize_csv_cell(item.gaps),
                    sanitize_csv_cell(item.explanation),
                    sanitize_csv_cell(item.limitations),
                    sanitize_csv_cell(item.matched_at.isoformat()),
                ]
            )
        return (
            output.getvalue(),
            "text/csv; charset=utf-8",
            f"job-{job_id}-matches.csv",
        )

    async def get_match_detail(
        self,
        current_user: CurrentUser,
        match_id: UUID,
    ) -> CandidateMatchItem:
        rows = await self.supabase.select(
            TableName.CANDIDATE_JOB_MATCHES.value,
            select="*",
            filters={"id": f"eq.{match_id}"},
            limit=1,
            use_service_role=True,
        )
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Match not found",
            )
        match_row = rows[0]
        ensure_organization_access(current_user, match_row["organization_id"])

        cand_rows = await self.supabase.select(
            TableName.CANDIDATES.value,
            select="id,full_name,email,current_title,location,years_experience,pipeline_stage",
            filters={
                "id": f"eq.{match_row['candidate_id']}",
                "organization_id": f"eq.{match_row['organization_id']}",
            },
            limit=1,
            use_service_role=True,
        )
        cand = cand_rows[0] if cand_rows else None
        return _build_match_item(match_row, cand)
