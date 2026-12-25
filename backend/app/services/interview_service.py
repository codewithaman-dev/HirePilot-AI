"""Service layer for organization-scoped interview scheduling, timezones, and conflict detection."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status

from app.core.audit import AuditService
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient
from app.models.entities import ActorType, ApprovalStatus, TableName
from app.schemas.interviews import (
    InterviewConflictCheckRequest,
    InterviewConflictCheckResponse,
    InterviewConflictItem,
    InterviewCreateRequest,
    InterviewDeleteResponse,
    InterviewEventItem,
    InterviewListResponse,
    InterviewUpdateRequest,
)
from app.services.google_calendar_oauth import resolve_calendar_adapter_for_org
from app.tools.adapters import (
    detect_conflicts,
    normalize_to_utc,
    validate_timezone,
)


class InterviewService:
    """CRUD service for interview_events strictly isolated by organization_id."""

    def __init__(self, supabase: SupabaseClient, audit: AuditService) -> None:
        self.supabase = supabase
        self.audit = audit

    async def _enrich(
        self,
        organization_id: UUID,
        rows: list[dict[str, Any]],
    ) -> list[InterviewEventItem]:
        if not rows:
            return []
        candidate_ids = {str(r["candidate_id"]) for r in rows if r.get("candidate_id")}
        job_ids = {str(r["job_id"]) for r in rows if r.get("job_id")}
        cand_names: dict[str, str] = {}
        job_titles: dict[str, str] = {}

        if candidate_ids:
            cands = await self.supabase.select(
                TableName.CANDIDATES.value,
                select="id,full_name",
                filters={
                    "organization_id": f"eq.{organization_id}",
                    "id": f"in.({','.join(sorted(candidate_ids))})",
                },
                limit=len(candidate_ids),
                use_service_role=True,
            )
            cand_names = {str(r["id"]): str(r.get("full_name") or "") for r in cands}

        if job_ids:
            jobs = await self.supabase.select(
                TableName.JOBS.value,
                select="id,title",
                filters={
                    "organization_id": f"eq.{organization_id}",
                    "id": f"in.({','.join(sorted(job_ids))})",
                },
                limit=len(job_ids),
                use_service_role=True,
            )
            job_titles = {str(r["id"]): str(r.get("title") or "") for r in jobs}

        return [
            InterviewEventItem.model_validate(
                {
                    **r,
                    "candidate_name": cand_names.get(str(r.get("candidate_id"))),
                    "job_title": job_titles.get(str(r.get("job_id"))) if r.get("job_id") else None,
                    "timezone": r.get("timezone") or "UTC",
                    "calendar_provider": r.get("calendar_provider") or "demo_calendar",
                    "is_demo_event": bool(r.get("is_demo_event", True)),
                }
            )
            for r in rows
        ]

    async def _verify_exists(self, table: str, organization_id: UUID, entity_id: UUID, label: str) -> dict[str, Any]:
        rows = await self.supabase.select(
            table,
            select="*",
            filters={"id": f"eq.{entity_id}", "organization_id": f"eq.{organization_id}"},
            limit=1,
            use_service_role=True,
        )
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"{label} not found in active organization",
            )
        return rows[0]

    async def _find_conflicts(
        self,
        organization_id: UUID,
        *,
        start: datetime,
        end: datetime,
        exclude_interview_id: UUID | None = None,
        candidate_id: UUID | None = None,
        interviewer_email: str | None = None,
    ) -> list[InterviewConflictItem]:
        rows = await self.supabase.select(
            TableName.INTERVIEW_EVENTS.value,
            select="id,candidate_id,scheduled_start,scheduled_end,status,interview_type,interviewer_email",
            filters={"organization_id": f"eq.{organization_id}"},
            limit=500,
            use_service_role=True,
        )
        overlaps = detect_conflicts(
            start,
            end,
            rows,
            exclude_event_id=str(exclude_interview_id) if exclude_interview_id else None,
        )
        if candidate_id is not None or (interviewer_email and interviewer_email.strip()):
            email_low = (interviewer_email or "").strip().lower()
            overlaps = [
                ev
                for ev in overlaps
                if (candidate_id is not None and str(ev.get("candidate_id")) == str(candidate_id))
                or (email_low and str(ev.get("interviewer_email") or "").strip().lower() == email_low)
            ]

        if not overlaps:
            return []

        cand_ids = {str(ev["candidate_id"]) for ev in overlaps if ev.get("candidate_id")}
        cand_names: dict[str, str] = {}
        if cand_ids:
            cands = await self.supabase.select(
                TableName.CANDIDATES.value,
                select="id,full_name",
                filters={
                    "organization_id": f"eq.{organization_id}",
                    "id": f"in.({','.join(sorted(cand_ids))})",
                },
                limit=len(cand_ids),
                use_service_role=True,
            )
            cand_names = {str(r["id"]): str(r.get("full_name") or "") for r in cands}

        items: list[InterviewConflictItem] = []
        for ev in overlaps:
            items.append(
                InterviewConflictItem(
                    id=UUID(str(ev["id"])),
                    candidate_id=UUID(str(ev["candidate_id"])) if ev.get("candidate_id") else None,
                    candidate_name=cand_names.get(str(ev.get("candidate_id") or "")),
                    scheduled_start=normalize_to_utc(ev["scheduled_start"]),
                    scheduled_end=normalize_to_utc(ev["scheduled_end"]),
                    status=str(ev.get("status") or "scheduled"),
                    interview_type=ev.get("interview_type"),
                    interviewer_email=ev.get("interviewer_email"),
                )
            )
        return items

    async def check_conflicts(
        self,
        current_user: CurrentUser,
        payload: InterviewConflictCheckRequest,
    ) -> InterviewConflictCheckResponse:
        org_id = current_user.organization_id
        assert org_id is not None
        conflicts = await self._find_conflicts(
            org_id,
            start=payload.scheduled_start,
            end=payload.scheduled_end,
            exclude_interview_id=payload.exclude_interview_id,
            candidate_id=payload.candidate_id,
            interviewer_email=payload.interviewer_email,
        )
        return InterviewConflictCheckResponse(has_conflicts=bool(conflicts), conflicts=conflicts)

    async def list_interviews(
        self,
        current_user: CurrentUser,
        *,
        status_filter: str | None = None,
        candidate_id: UUID | None = None,
        job_id: UUID | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> InterviewListResponse:
        org_id = current_user.organization_id
        assert org_id is not None
        filters: dict[str, str] = {"organization_id": f"eq.{org_id}"}
        if status_filter:
            filters["status"] = f"eq.{status_filter}"
        if candidate_id:
            filters["candidate_id"] = f"eq.{candidate_id}"
        if job_id:
            filters["job_id"] = f"eq.{job_id}"

        offset = (page - 1) * page_size
        total = await self.supabase.count(
            TableName.INTERVIEW_EVENTS.value,
            filters=filters,
            use_service_role=True,
        )
        rows = await self.supabase.select(
            TableName.INTERVIEW_EVENTS.value,
            select="*",
            filters=filters,
            order="scheduled_start.asc",
            limit=page_size,
            offset=offset,
            use_service_role=True,
        )
        items = await self._enrich(org_id, rows)
        return InterviewListResponse(items=items, total=total, page=page, page_size=page_size)

    async def create_interview(
        self,
        current_user: CurrentUser,
        payload: InterviewCreateRequest,
    ) -> InterviewEventItem:
        org_id = current_user.organization_id
        assert org_id is not None
        await self._verify_exists(TableName.CANDIDATES.value, org_id, payload.candidate_id, "Candidate")
        if payload.job_id:
            await self._verify_exists(TableName.JOBS.value, org_id, payload.job_id, "Job")
        if payload.approval_request_id:
            approval = await self._verify_exists(
                TableName.APPROVAL_REQUESTS.value,
                org_id,
                payload.approval_request_id,
                "Approval request",
            )
            if approval.get("status") not in {ApprovalStatus.APPROVED.value, ApprovalStatus.EXECUTED.value}:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Linked approval request must be approved or executed",
                )
            if approval.get("action_type") not in {"schedule_interview", "create_interview"}:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Linked approval request is not for interview scheduling",
                )
            if (
                approval.get("target_entity_type") == "candidate"
                and approval.get("target_entity_id")
                and str(approval["target_entity_id"]) != str(payload.candidate_id)
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Linked approval request targets a different candidate",
                )

        tz_name = validate_timezone(payload.timezone)
        start_utc = normalize_to_utc(payload.scheduled_start, tz_name)
        end_utc = normalize_to_utc(payload.scheduled_end, tz_name)
        if end_utc <= start_utc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="scheduled_end must be after scheduled_start",
            )

        conflicts = await self._find_conflicts(org_id, start=start_utc, end=end_utc)
        if conflicts and not payload.allow_conflicts:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "message": f"Interview overlaps {len(conflicts)} existing scheduled interview(s).",
                    "conflicts": [c.model_dump(mode="json") for c in conflicts],
                },
            )

        adapter = await resolve_calendar_adapter_for_org(self.supabase, org_id)
        is_demo = bool(getattr(adapter, "is_mock", True))
        provider_name = "demo_calendar" if is_demo else str(getattr(adapter, "provider", "google_calendar"))

        inserted = await self.supabase.insert(
            TableName.INTERVIEW_EVENTS.value,
            {
                "organization_id": str(org_id),
                "candidate_id": str(payload.candidate_id),
                "job_id": str(payload.job_id) if payload.job_id else None,
                "approval_request_id": (
                    str(payload.approval_request_id) if payload.approval_request_id else None
                ),
                "scheduled_start": start_utc.isoformat(),
                "scheduled_end": end_utc.isoformat(),
                "timezone": tz_name,
                "interview_type": payload.interview_type,
                "interviewer_name": payload.interviewer_name,
                "interviewer_email": payload.interviewer_email,
                "meeting_link": payload.meeting_link,
                "calendar_provider": provider_name,
                "is_demo_event": is_demo,
                "status": "scheduled",
                "notes": payload.notes,
                "created_by": str(current_user.user_id),
            },
            returning=True,
            use_service_role=True,
        )
        record = inserted[0]
        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="interview.created",
            entity_type="interview_event",
            entity_id=record["id"],
            details={
                "candidate_id": str(payload.candidate_id),
                "interview_type": payload.interview_type,
                "timezone": tz_name,
                "is_demo_event": is_demo,
            },
        )
        item = (await self._enrich(org_id, [record]))[0]
        item.conflicts = conflicts
        return item

    async def update_interview(
        self,
        current_user: CurrentUser,
        interview_id: UUID,
        payload: InterviewUpdateRequest,
    ) -> InterviewEventItem:
        org_id = current_user.organization_id
        assert org_id is not None
        existing = await self._verify_exists(TableName.INTERVIEW_EVENTS.value, org_id, interview_id, "Interview")

        updates: dict[str, Any] = payload.model_dump(exclude_unset=True)
        allow_conflicts = bool(updates.pop("allow_conflicts", False))
        if not updates:
            return (await self._enrich(org_id, [existing]))[0]

        tz_name = validate_timezone(updates.get("timezone") or existing.get("timezone") or "UTC")
        next_start = normalize_to_utc(updates.get("scheduled_start") or existing["scheduled_start"], tz_name)
        next_end = normalize_to_utc(updates.get("scheduled_end") or existing["scheduled_end"], tz_name)
        if next_end <= next_start:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="scheduled_end must be after scheduled_start",
            )

        next_status = str(updates.get("status") or existing.get("status") or "scheduled")
        conflicts: list[InterviewConflictItem] = []
        if next_status != "cancelled" and (
            "scheduled_start" in updates or "scheduled_end" in updates or "status" in updates
        ):
            conflicts = await self._find_conflicts(
                org_id,
                start=next_start,
                end=next_end,
                exclude_interview_id=interview_id,
            )
            if conflicts and not allow_conflicts:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={
                        "message": f"Rescheduled interview overlaps {len(conflicts)} existing interview(s).",
                        "conflicts": [c.model_dump(mode="json") for c in conflicts],
                    },
                )

        if "scheduled_start" in updates and updates["scheduled_start"] is not None:
            updates["scheduled_start"] = next_start.isoformat()
        if "scheduled_end" in updates and updates["scheduled_end"] is not None:
            updates["scheduled_end"] = next_end.isoformat()
        if "timezone" in updates and updates["timezone"] is not None:
            updates["timezone"] = tz_name

        updated = await self.supabase.update(
            TableName.INTERVIEW_EVENTS.value,
            {"id": f"eq.{interview_id}", "organization_id": f"eq.{org_id}"},
            updates,
            returning=True,
            use_service_role=True,
        )
        record = updated[0] if updated else {**existing, **updates}
        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="interview.updated",
            entity_type="interview_event",
            entity_id=interview_id,
            details={"fields": sorted(updates.keys()), "status": record.get("status")},
        )
        item = (await self._enrich(org_id, [record]))[0]
        item.conflicts = conflicts
        return item

    async def delete_interview(
        self,
        current_user: CurrentUser,
        interview_id: UUID,
    ) -> InterviewDeleteResponse:
        org_id = current_user.organization_id
        assert org_id is not None
        deleted = await self.supabase.delete(
            TableName.INTERVIEW_EVENTS.value,
            filters={"id": f"eq.{interview_id}", "organization_id": f"eq.{org_id}"},
            returning=True,
            use_service_role=True,
        )
        if not deleted:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Interview not found")
        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="interview.deleted",
            entity_type="interview_event",
            entity_id=interview_id,
        )
        return InterviewDeleteResponse(deleted=True, id=interview_id)
