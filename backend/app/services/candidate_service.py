"""Service layer for candidate directory, profile detail, updates, and deletion."""

from __future__ import annotations

from collections import defaultdict
import logging
import math
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status

from app.core.audit import AuditService
from app.core.security import CurrentUser, ensure_organization_access
from app.core.supabase import SupabaseClient, SupabaseRequestError
from app.models.entities import ActorType, TableName
from app.schemas.candidates import (
    CandidateDeleteResponse,
    CandidateDetailResponse,
    CandidateLinkedResume,
    CandidateListItem,
    CandidateListResponse,
    CandidateUpdateRequest,
)
from app.schemas.resumes import (
    FieldConfidence,
    ParsedCertificationItem,
    ParsedEducationItem,
    ParsedProjectItem,
    ParsedWorkExperienceItem,
)

logger = logging.getLogger(__name__)


def _coerce_str_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    result: list[str] = []
    for item in value:
        if item is None:
            continue
        text = str(item).strip()
        if text:
            result.append(text)
    return result


def _coerce_float(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _build_linked_resume(row: dict[str, Any], candidate_name: str | None = None) -> CandidateLinkedResume:
    extracted_json = row.get("extracted_json")
    if not isinstance(extracted_json, dict):
        extracted_json = {}
    return CandidateLinkedResume(
        id=UUID(str(row["id"])),
        organization_id=UUID(str(row["organization_id"])),
        candidate_id=UUID(str(row["candidate_id"])) if row.get("candidate_id") else None,
        candidate_name=candidate_name,
        file_name=str(row.get("file_name") or ""),
        mime_type=str(row.get("mime_type") or ""),
        file_size_bytes=int(row.get("file_size_bytes") or 0),
        sha256_hash=row.get("sha256_hash"),
        storage_bucket=str(row.get("storage_bucket") or "resumes"),
        storage_path=str(row.get("storage_path") or ""),
        parse_status=str(row.get("parse_status") or "pending"),
        extraction_method=row.get("extraction_method"),
        is_scanned=bool(row.get("is_scanned", False)),
        ocr_attempted=bool(row.get("ocr_attempted", False)),
        ocr_status=row.get("ocr_status"),
        page_count=row.get("page_count"),
        char_count=row.get("char_count"),
        confidence_score=_coerce_float(row.get("confidence_score")),
        error_code=row.get("error_code"),
        error_message=row.get("error_message"),
        prompt_injection_flags=_coerce_str_list(row.get("prompt_injection_flags")),
        retry_count=int(row.get("retry_count") or 0),
        processing_started_at=row.get("processing_started_at"),
        processing_completed_at=row.get("processing_completed_at"),
        uploaded_by=UUID(str(row["uploaded_by"])) if row.get("uploaded_by") else None,
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
        raw_text=row.get("raw_text"),
        extracted_json=extracted_json,
    )


class CandidateService:
    """Organization-scoped candidate directory and profile management."""

    def __init__(self, supabase: SupabaseClient, audit: AuditService) -> None:
        self.supabase = supabase
        self.audit = audit

    async def list_candidates(
        self,
        current_user: CurrentUser,
        *,
        search: str | None = None,
        pipeline_stage: str | None = None,
        parse_status: str | None = None,
        skill: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> CandidateListResponse:
        org_id = current_user.organization_id
        candidate_filters: dict[str, str] = {"organization_id": f"eq.{org_id}"}
        if pipeline_stage:
            candidate_filters["pipeline_stage"] = f"eq.{pipeline_stage}"

        candidate_rows = await self.supabase.select_all(
            TableName.CANDIDATES.value,
            select=(
                "id,organization_id,full_name,email,phone,location,current_title,"
                "years_experience,skills,summary,source,pipeline_stage,created_at,updated_at"
            ),
            filters=candidate_filters,
            order="created_at.desc",
            use_service_role=True,
        )
        resume_rows = await self.supabase.select_all(
            TableName.RESUMES.value,
            select="id,candidate_id,parse_status,confidence_score,prompt_injection_flags,created_at",
            filters={"organization_id": f"eq.{org_id}"},
            order="created_at.desc",
            use_service_role=True,
        )

        resumes_by_candidate: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for resume in resume_rows:
            cid = resume.get("candidate_id")
            if cid:
                resumes_by_candidate[str(cid)].append(resume)

        search_q = search.strip().lower() if search and search.strip() else None
        skill_q = skill.strip().lower() if skill and skill.strip() else None
        parse_status_q = parse_status.strip().lower() if parse_status and parse_status.strip() else None

        filtered: list[CandidateListItem] = []
        for row in candidate_rows:
            cid = str(row["id"])
            linked = resumes_by_candidate.get(cid, [])
            latest = linked[0] if linked else None
            latest_parse_status = str(latest["parse_status"]) if latest and latest.get("parse_status") else None

            if parse_status_q and (latest_parse_status or "").lower() != parse_status_q:
                continue

            skills_list = _coerce_str_list(row.get("skills"))
            if skill_q and not any(skill_q in item.lower() for item in skills_list):
                continue

            if search_q:
                haystack_parts = [
                    str(row.get("full_name") or ""),
                    str(row.get("email") or ""),
                    str(row.get("current_title") or ""),
                    str(row.get("location") or ""),
                    str(row.get("summary") or ""),
                    " ".join(skills_list),
                ]
                if not any(search_q in part.lower() for part in haystack_parts if part):
                    continue

            filtered.append(
                CandidateListItem(
                    id=UUID(cid),
                    organization_id=UUID(str(row["organization_id"])),
                    full_name=str(row.get("full_name") or "Unknown Candidate"),
                    email=row.get("email"),
                    phone=row.get("phone"),
                    location=row.get("location"),
                    current_title=row.get("current_title"),
                    years_experience=_coerce_float(row.get("years_experience")),
                    skills=skills_list,
                    summary=row.get("summary"),
                    source=row.get("source"),
                    pipeline_stage=str(row.get("pipeline_stage") or "new"),
                    parse_status=latest_parse_status,
                    resume_count=len(linked),
                    latest_resume_id=UUID(str(latest["id"])) if latest and latest.get("id") else None,
                    confidence_score=_coerce_float(latest.get("confidence_score")) if latest else None,
                    prompt_injection_flagged=any(
                        bool(_coerce_str_list(item.get("prompt_injection_flags")))
                        for item in linked
                    ),
                    created_at=row.get("created_at"),
                    updated_at=row.get("updated_at"),
                )
            )

        total = len(filtered)
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        start = (page - 1) * page_size
        page_items = filtered[start : start + page_size]

        return CandidateListResponse(
            items=page_items,
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    async def get_candidate(
        self,
        current_user: CurrentUser,
        candidate_id: UUID,
    ) -> CandidateDetailResponse:
        row = await self._get_candidate_for_org(current_user, candidate_id)
        resume_rows = await self.supabase.select_all(
            TableName.RESUMES.value,
            select=(
                "id,organization_id,candidate_id,storage_bucket,storage_path,file_name,"
                "mime_type,file_size_bytes,sha256_hash,parse_status,raw_text,extracted_json,"
                "prompt_injection_flags,extraction_method,is_scanned,ocr_attempted,ocr_status,"
                "page_count,char_count,confidence_score,error_code,error_message,"
                "processing_started_at,processing_completed_at,retry_count,uploaded_by,"
                "created_at,updated_at"
            ),
            filters={
                "organization_id": f"eq.{current_user.organization_id}",
                "candidate_id": f"eq.{candidate_id}",
            },
            order="created_at.desc",
            use_service_role=True,
        )

        candidate_name = str(row.get("full_name") or "") or None
        linked_resumes = [_build_linked_resume(r, candidate_name=candidate_name) for r in resume_rows]
        latest_resume = linked_resumes[0] if linked_resumes else None
        latest_extracted = latest_resume.extracted_json if latest_resume else {}

        raw_field_conf = row.get("field_confidence")
        if not isinstance(raw_field_conf, dict) or not raw_field_conf:
            raw_field_conf = latest_extracted.get("field_confidence") if isinstance(latest_extracted, dict) else {}

        parsed_field_confidence: dict[str, FieldConfidence] = {}
        if isinstance(raw_field_conf, dict):
            for key, val in raw_field_conf.items():
                if isinstance(val, dict):
                    try:
                        parsed_field_confidence[str(key)] = FieldConfidence.model_validate(val)
                    except Exception:
                        continue

        extraction_notes = _coerce_str_list(row.get("extraction_notes"))
        uncertainty_notes = _coerce_str_list(
            latest_extracted.get("uncertainty_notes") if isinstance(latest_extracted, dict) else []
        )
        if not extraction_notes and uncertainty_notes:
            extraction_notes = list(uncertainty_notes)
        elif extraction_notes and not uncertainty_notes:
            uncertainty_notes = list(extraction_notes)

        evidence_snippets = _coerce_str_list(
            latest_extracted.get("evidence_snippets") if isinstance(latest_extracted, dict) else []
        )
        years_evidence = (
            latest_extracted.get("years_experience_evidence")
            if isinstance(latest_extracted, dict)
            else None
        )
        overall_confidence = (
            _coerce_float(latest_extracted.get("overall_confidence"))
            if isinstance(latest_extracted, dict)
            else None
        )
        if overall_confidence is None and latest_resume is not None:
            overall_confidence = latest_resume.confidence_score

        combined_flags: list[str] = []
        seen_flags: set[str] = set()
        for resume in linked_resumes:
            for flag in resume.prompt_injection_flags:
                if flag not in seen_flags:
                    seen_flags.add(flag)
                    combined_flags.append(flag)

        return CandidateDetailResponse(
            id=UUID(str(row["id"])),
            organization_id=UUID(str(row["organization_id"])),
            full_name=str(row.get("full_name") or "Unknown Candidate"),
            email=row.get("email"),
            phone=row.get("phone"),
            location=row.get("location"),
            current_title=row.get("current_title"),
            years_experience=_coerce_float(row.get("years_experience")),
            years_experience_evidence=years_evidence,
            summary=row.get("summary"),
            source=row.get("source"),
            pipeline_stage=str(row.get("pipeline_stage") or "new"),
            skills=_coerce_str_list(row.get("skills")),
            education=[
                ParsedEducationItem.model_validate(item)
                for item in (row.get("education") or [])
                if isinstance(item, dict)
            ],
            work_history=[
                ParsedWorkExperienceItem.model_validate(item)
                for item in (row.get("work_history") or [])
                if isinstance(item, dict)
            ],
            projects=[
                ParsedProjectItem.model_validate(item)
                for item in (row.get("projects") or [])
                if isinstance(item, dict)
            ],
            certifications=[
                ParsedCertificationItem.model_validate(item)
                for item in (row.get("certifications") or [])
                if isinstance(item, dict)
            ],
            linkedin_url=row.get("linkedin_url"),
            github_url=row.get("github_url"),
            portfolio_url=row.get("portfolio_url"),
            field_confidence=parsed_field_confidence,
            overall_confidence=overall_confidence,
            extraction_notes=extraction_notes,
            uncertainty_notes=uncertainty_notes,
            evidence_snippets=evidence_snippets,
            prompt_injection_flags=combined_flags,
            resumes=linked_resumes,
            created_by=UUID(str(row["created_by"])) if row.get("created_by") else None,
            created_at=row.get("created_at"),
            updated_at=row.get("updated_at"),
        )

    async def update_candidate(
        self,
        current_user: CurrentUser,
        candidate_id: UUID,
        payload: CandidateUpdateRequest,
    ) -> CandidateDetailResponse:
        await self._get_candidate_for_org(current_user, candidate_id)
        updates = payload.model_dump(exclude_unset=True, mode="json")
        if not updates:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No candidate fields provided to update",
            )

        updated_rows = await self.supabase.update(
            TableName.CANDIDATES.value,
            filters={
                "id": f"eq.{candidate_id}",
                "organization_id": f"eq.{current_user.organization_id}",
            },
            payload=updates,
            returning=True,
            use_service_role=True,
        )
        if not updated_rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Candidate not found",
            )

        await self.audit.record_safe(
            organization_id=current_user.organization_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="candidate.updated",
            entity_type="candidate",
            entity_id=candidate_id,
            details={"updated_fields": sorted(updates.keys())},
        )
        return await self.get_candidate(current_user, candidate_id)

    async def delete_candidate(
        self,
        current_user: CurrentUser,
        candidate_id: UUID,
        *,
        delete_resumes: bool = True,
    ) -> CandidateDeleteResponse:
        existing = await self._get_candidate_for_org(current_user, candidate_id)
        org_id = current_user.organization_id

        linked_resumes = await self.supabase.select_all(
            TableName.RESUMES.value,
            select="id,storage_bucket,storage_path",
            filters={
                "organization_id": f"eq.{org_id}",
                "candidate_id": f"eq.{candidate_id}",
            },
            use_service_role=True,
        )

        deleted_resumes_count = 0
        if delete_resumes and linked_resumes:
            paths_by_bucket: dict[str, list[str]] = defaultdict(list)
            for resume in linked_resumes:
                bucket = str(resume.get("storage_bucket") or "resumes")
                path = str(resume.get("storage_path") or "").strip()
                if (
                    bucket == "resumes"
                    and path
                    and org_id is not None
                    and path.startswith(f"{org_id}/")
                    and ".." not in path.split("/")
                ):
                    paths_by_bucket[bucket].append(path)

            deleted_rows = await self.supabase.delete(
                TableName.RESUMES.value,
                filters={
                    "organization_id": f"eq.{org_id}",
                    "candidate_id": f"eq.{candidate_id}",
                },
                returning=True,
                use_service_role=True,
            )
            deleted_resumes_count = len(deleted_rows) if deleted_rows else len(linked_resumes)

            for bucket, paths in paths_by_bucket.items():
                try:
                    await self.supabase.delete_storage_objects(
                        bucket,
                        paths,
                        use_service_role=True,
                    )
                except SupabaseRequestError as exc:
                    logger.warning(
                        "Failed to clean up storage objects for candidate %s in bucket %s: %s",
                        candidate_id,
                        bucket,
                        exc,
                    )
        elif not delete_resumes and linked_resumes:
            await self.supabase.update(
                TableName.RESUMES.value,
                filters={
                    "organization_id": f"eq.{org_id}",
                    "candidate_id": f"eq.{candidate_id}",
                },
                payload={"candidate_id": None},
                returning=False,
                use_service_role=True,
            )

        deleted_candidates = await self.supabase.delete(
            TableName.CANDIDATES.value,
            filters={
                "id": f"eq.{candidate_id}",
                "organization_id": f"eq.{org_id}",
            },
            returning=True,
            use_service_role=True,
        )
        if not deleted_candidates:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Candidate not found",
            )

        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="candidate.deleted",
            entity_type="candidate",
            entity_id=candidate_id,
            details={
                "full_name": existing.get("full_name"),
                "delete_resumes": delete_resumes,
                "deleted_resumes_count": deleted_resumes_count,
            },
        )
        return CandidateDeleteResponse(
            deleted=True,
            candidate_id=candidate_id,
            organization_id=org_id,  # type: ignore[arg-type]
            deleted_resumes_count=deleted_resumes_count,
        )

    async def _get_candidate_for_org(
        self,
        current_user: CurrentUser,
        candidate_id: UUID,
    ) -> dict[str, Any]:
        rows = await self.supabase.select(
            TableName.CANDIDATES.value,
            select="*",
            filters={"id": f"eq.{candidate_id}"},
            limit=1,
            use_service_role=True,
        )
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Candidate not found",
            )
        candidate = rows[0]
        ensure_organization_access(current_user, candidate["organization_id"])
        return candidate
