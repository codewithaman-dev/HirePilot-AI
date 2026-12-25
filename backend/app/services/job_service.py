"""Service layer for organization-scoped job requisitions and AI JD analysis."""

from __future__ import annotations

from collections import Counter
import math
import re
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status

from app.core.audit import AuditService
from app.core.config import Settings
from app.core.security import CurrentUser, ensure_organization_access
from app.core.supabase import SupabaseClient
from app.models.entities import ActorType, TableName
from app.schemas.jobs import (
    AnalyzedJobRequirements,
    JobAnalyzeRequest,
    JobCreateRequest,
    JobDeleteResponse,
    JobDetailResponse,
    JobListResponse,
    JobSummary,
    JobUpdateRequest,
    ScoringWeights,
    normalize_job_status,
)
from app.services.job_analyzer_service import (
    JobAnalysisError,
    parse_job_description_with_gemini,
)

VALID_JOB_STATUSES: frozenset[str] = frozenset(
    {"draft", "open", "paused", "closed", "archived"}
)


def coerce_str_list(value: Any) -> list[str]:
    """Coerce a JSON list/value into a clean list of non-empty strings."""
    if not isinstance(value, list):
        return []
    items: list[str] = []
    for entry in value:
        if entry is None:
            continue
        text = str(entry).strip()
        if text:
            items.append(text)
    return items


def coerce_float(value: Any) -> float | None:
    """Safely coerce a numeric field to float or None."""
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _coerce_dict(value: Any) -> dict[str, Any]:
    return dict(value) if isinstance(value, dict) else {}


def _parse_weights(value: Any) -> ScoringWeights:
    if isinstance(value, ScoringWeights):
        return value
    if isinstance(value, dict) and value:
        try:
            return ScoringWeights.model_validate(value)
        except Exception:
            return ScoringWeights()
    return ScoringWeights()


def build_job_summary(row: dict[str, Any], *, match_count: int = 0) -> JobSummary:
    """Build a JobSummary schema from a database job row."""
    req_json = _coerce_dict(row.get("requirements_json"))
    required_skills = coerce_str_list(row.get("required_skills")) or coerce_str_list(
        req_json.get("required_skills")
    )
    preferred_skills = coerce_str_list(row.get("preferred_skills")) or coerce_str_list(
        req_json.get("preferred_skills")
    )
    min_exp = coerce_float(row.get("minimum_experience"))
    if min_exp is None:
        min_exp = coerce_float(req_json.get("minimum_experience"))

    return JobSummary(
        id=UUID(str(row["id"])),
        organization_id=UUID(str(row["organization_id"])),
        title=str(row.get("title") or ""),
        department=row.get("department"),
        location=row.get("location"),
        employment_type=row.get("employment_type"),
        status=normalize_job_status(row.get("status") or "draft"),
        required_skills=required_skills,
        preferred_skills=preferred_skills,
        minimum_experience=min_exp,
        scoring_weights=_parse_weights(row.get("scoring_weights")),
        match_count=match_count,
        ai_analyzed_at=row.get("ai_analyzed_at"),
        created_by=UUID(str(row["created_by"])) if row.get("created_by") else None,
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
    )


def build_job_detail(row: dict[str, Any], *, match_count: int = 0) -> JobDetailResponse:
    """Build a JobDetailResponse schema from a database job row."""
    summary = build_job_summary(row, match_count=match_count)
    req_json = _coerce_dict(row.get("requirements_json"))
    education = coerce_str_list(row.get("education_requirements")) or coerce_str_list(
        req_json.get("education_requirements")
    )
    responsibilities = coerce_str_list(row.get("responsibilities")) or coerce_str_list(
        req_json.get("responsibilities")
    )
    return JobDetailResponse(
        **summary.model_dump(),
        description_text=str(row.get("description_text") or ""),
        education_requirements=education,
        responsibilities=responsibilities,
        requirements_json=req_json,
        rubric_json=_coerce_dict(row.get("rubric_json")),
    )


async def fetch_job_for_org(
    supabase: SupabaseClient,
    current_user: CurrentUser,
    job_id: UUID,
) -> dict[str, Any]:
    """Fetch a job row by ID and enforce active organization access."""
    rows = await supabase.select(
        TableName.JOBS.value,
        select="*",
        filters={"id": f"eq.{job_id}"},
        limit=1,
        use_service_role=True,
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found",
        )
    job = rows[0]
    ensure_organization_access(current_user, job["organization_id"])
    return job


class JobService:
    """Organization-scoped job CRUD, AI JD analysis, archiving, and deletion."""

    def __init__(
        self,
        supabase: SupabaseClient,
        audit: AuditService,
        settings: Settings | None = None,
    ) -> None:
        self.supabase = supabase
        self.audit = audit
        self.settings = settings

    async def _count_job_matches(self, org_id: UUID, job_id: UUID) -> int:
        return await self.supabase.count(
            TableName.CANDIDATE_JOB_MATCHES.value,
            filters={
                "organization_id": f"eq.{org_id}",
                "job_id": f"eq.{job_id}",
            },
            use_service_role=True,
        )

    async def list_jobs(
        self,
        current_user: CurrentUser,
        *,
        search: str | None = None,
        status_filter: str | None = None,
        employment_type: str | None = None,
        department: str | None = None,
        sort_by: str = "created_at",
        sort_order: str = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> JobListResponse:
        org_id = current_user.organization_id
        normalized_status: str | None = None
        if status_filter is not None and status_filter.strip():
            normalized_status = str(normalize_job_status(status_filter))
            if normalized_status not in VALID_JOB_STATUSES:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail=f"Invalid job status filter: {status_filter}",
                )

        job_rows = await self.supabase.select_all(
            TableName.JOBS.value,
            select="*",
            filters={"organization_id": f"eq.{org_id}"},
            order="created_at.desc",
            use_service_role=True,
        )
        match_rows = await self.supabase.select_all(
            TableName.CANDIDATE_JOB_MATCHES.value,
            select="id,job_id",
            filters={"organization_id": f"eq.{org_id}"},
            use_service_role=True,
        )
        match_counts = Counter(
            str(row["job_id"]) for row in match_rows if row.get("job_id")
        )

        search_q = search.strip().lower() if search and search.strip() else None
        emp_q = (
            re.sub(r"[\s_-]+", "-", employment_type.strip().lower())
            if employment_type and employment_type.strip()
            else None
        )
        dept_q = department.strip().lower() if department and department.strip() else None

        filtered: list[JobSummary] = []
        for row in job_rows:
            row_status = str(normalize_job_status(row.get("status") or "draft"))
            if normalized_status and row_status != normalized_status:
                continue
            if emp_q:
                row_emp = re.sub(
                    r"[\s_-]+", "-", str(row.get("employment_type") or "").strip().lower()
                )
                if row_emp != emp_q:
                    continue
            if dept_q and str(row.get("department") or "").strip().lower() != dept_q:
                continue

            summary = build_job_summary(row, match_count=match_counts.get(str(row["id"]), 0))
            if search_q:
                haystack = " ".join(
                    [
                        summary.title,
                        summary.department or "",
                        summary.location or "",
                        summary.employment_type or "",
                        str(row.get("description_text") or ""),
                        *summary.required_skills,
                        *summary.preferred_skills,
                    ]
                ).lower()
                if search_q not in haystack:
                    continue

            filtered.append(summary)

        reverse = sort_order == "desc"
        if sort_by == "minimum_experience":
            with_exp = [item for item in filtered if item.minimum_experience is not None]
            without_exp = [item for item in filtered if item.minimum_experience is None]
            with_exp.sort(
                key=lambda item: float(item.minimum_experience or 0.0),
                reverse=reverse,
            )
            filtered = with_exp + without_exp
        elif sort_by == "title":
            filtered.sort(key=lambda item: item.title.lower(), reverse=reverse)
        elif sort_by == "updated_at":
            filtered.sort(
                key=lambda item: item.updated_at.isoformat() if item.updated_at else "",
                reverse=reverse,
            )
        else:
            filtered.sort(
                key=lambda item: item.created_at.isoformat() if item.created_at else "",
                reverse=reverse,
            )

        total = len(filtered)
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        start = (page - 1) * page_size
        return JobListResponse(
            items=filtered[start : start + page_size],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    async def create_job(
        self,
        current_user: CurrentUser,
        payload: JobCreateRequest,
    ) -> JobDetailResponse:
        org_id = current_user.organization_id
        insert_payload: dict[str, Any] = {
            "organization_id": str(org_id),
            "title": payload.title,
            "department": payload.department,
            "location": payload.location,
            "employment_type": payload.employment_type,
            "description_text": payload.description_text,
            "status": payload.status,
            "required_skills": payload.required_skills,
            "preferred_skills": payload.preferred_skills,
            "minimum_experience": payload.minimum_experience,
            "education_requirements": payload.education_requirements,
            "responsibilities": payload.responsibilities,
            "scoring_weights": payload.scoring_weights.model_dump(mode="json"),
            "requirements_json": payload.requirements_json,
            "rubric_json": payload.rubric_json,
            "ai_analyzed_at": payload.ai_analyzed_at.isoformat() if payload.ai_analyzed_at else None,
            "created_by": str(current_user.user_id),
        }
        rows = await self.supabase.insert(
            TableName.JOBS.value,
            insert_payload,
            returning=True,
            use_service_role=True,
        )
        created = rows[0]
        job_id = UUID(str(created["id"]))
        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="job.created",
            entity_type="job",
            entity_id=job_id,
            details={"title": created.get("title"), "status": created.get("status")},
        )
        return build_job_detail(created, match_count=0)

    async def analyze_job_description(
        self,
        current_user: CurrentUser,
        payload: JobAnalyzeRequest,
    ) -> AnalyzedJobRequirements:
        try:
            result = await parse_job_description_with_gemini(
                payload.description_text,
                title=payload.title,
                settings=self.settings,
            )
        except JobAnalysisError as exc:
            status_map = {
                "gemini_not_configured": status.HTTP_503_SERVICE_UNAVAILABLE,
                "gemini_timeout": status.HTTP_504_GATEWAY_TIMEOUT,
                "empty_job_description": status.HTTP_400_BAD_REQUEST,
            }
            raise HTTPException(
                status_code=status_map.get(exc.error_code, status.HTTP_502_BAD_GATEWAY),
                detail=exc.message,
            ) from exc

        await self.audit.record_safe(
            organization_id=current_user.organization_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="job.analyzed",
            entity_type="job",
            entity_id=None,
            details={
                "title": result.title,
                "required_skills_count": len(result.required_skills),
                "preferred_skills_count": len(result.preferred_skills),
                "model_version": result.model_version,
            },
        )
        return result

    async def get_job(
        self,
        current_user: CurrentUser,
        job_id: UUID,
    ) -> JobDetailResponse:
        row = await fetch_job_for_org(self.supabase, current_user, job_id)
        match_count = await self._count_job_matches(
            UUID(str(row["organization_id"])),
            job_id,
        )
        return build_job_detail(row, match_count=match_count)

    async def update_job(
        self,
        current_user: CurrentUser,
        job_id: UUID,
        payload: JobUpdateRequest,
    ) -> JobDetailResponse:
        existing = await fetch_job_for_org(self.supabase, current_user, job_id)
        org_id = UUID(str(existing["organization_id"]))
        updates: dict[str, Any] = {}

        for field_name in payload.model_fields_set:
            value = getattr(payload, field_name)
            if field_name == "scoring_weights" and value is not None:
                updates[field_name] = value.model_dump(mode="json")
            elif field_name == "ai_analyzed_at" and value is not None:
                updates[field_name] = value.isoformat()
            else:
                updates[field_name] = value

        # Keep required_skills and preferred_skills disjoint when either changes.
        if "required_skills" in updates or "preferred_skills" in updates:
            effective_req = (
                updates["required_skills"]
                if "required_skills" in updates
                else coerce_str_list(existing.get("required_skills"))
            )
            effective_pref = (
                updates["preferred_skills"]
                if "preferred_skills" in updates
                else coerce_str_list(existing.get("preferred_skills"))
            )
            req_lower = {s.lower() for s in effective_req}
            updates["preferred_skills"] = [
                s for s in effective_pref if s.lower() not in req_lower
            ]

        if not updates:
            match_count = await self._count_job_matches(org_id, job_id)
            return build_job_detail(existing, match_count=match_count)

        updated_rows = await self.supabase.update(
            TableName.JOBS.value,
            filters={
                "id": f"eq.{job_id}",
                "organization_id": f"eq.{org_id}",
            },
            payload=updates,
            returning=True,
            use_service_role=True,
        )
        if not updated_rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Job not found",
            )

        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="job.updated",
            entity_type="job",
            entity_id=job_id,
            details={"updated_fields": sorted(updates.keys())},
        )
        match_count = await self._count_job_matches(org_id, job_id)
        return build_job_detail(updated_rows[0], match_count=match_count)

    async def archive_job(
        self,
        current_user: CurrentUser,
        job_id: UUID,
    ) -> JobDetailResponse:
        existing = await fetch_job_for_org(self.supabase, current_user, job_id)
        org_id = UUID(str(existing["organization_id"]))
        updated_rows = await self.supabase.update(
            TableName.JOBS.value,
            filters={
                "id": f"eq.{job_id}",
                "organization_id": f"eq.{org_id}",
            },
            payload={"status": "archived"},
            returning=True,
            use_service_role=True,
        )
        if not updated_rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Job not found",
            )

        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="job.archived",
            entity_type="job",
            entity_id=job_id,
            details={
                "previous_status": existing.get("status"),
                "status": "archived",
            },
        )
        match_count = await self._count_job_matches(org_id, job_id)
        return build_job_detail(updated_rows[0], match_count=match_count)

    async def delete_job(
        self,
        current_user: CurrentUser,
        job_id: UUID,
    ) -> JobDeleteResponse:
        existing = await fetch_job_for_org(self.supabase, current_user, job_id)
        org_id = UUID(str(existing["organization_id"]))
        deleted_rows = await self.supabase.delete(
            TableName.JOBS.value,
            filters={
                "id": f"eq.{job_id}",
                "organization_id": f"eq.{org_id}",
            },
            returning=True,
            use_service_role=True,
        )
        if not deleted_rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Job not found",
            )

        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="job.deleted",
            entity_type="job",
            entity_id=job_id,
            details={"title": existing.get("title")},
        )
        return JobDeleteResponse(
            deleted=True,
            job_id=job_id,
            organization_id=org_id,
            title=existing.get("title"),
        )
