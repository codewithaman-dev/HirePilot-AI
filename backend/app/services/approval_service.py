"""Service layer for Human-in-the-Loop approval requests with expiry, tamper checks, and audit trail."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import logging
import time
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status

from app.agents.base import contains_protected_attribute_keys
from app.core.audit import AuditService
from app.core.permissions import has_permission
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient
from app.models.entities import ActorType, AgentRunStatus, ApprovalStatus, TableName, ToolLogStatus
from app.schemas.approvals import (
    ApprovalAuditEntry,
    ApprovalCreateRequest,
    ApprovalDecisionRequest,
    ApprovalDetailResponse,
    ApprovalListResponse,
    ApprovalRequestItem,
)
from app.tools.adapters import (
    ProviderError,
    compute_approval_payload_hash,
    get_calendar_adapter,
    get_email_adapter,
)
from app.tools.registry import build_default_tool_registry

logger = logging.getLogger(__name__)

_FINAL_OR_NON_PENDING_STATUSES = {
    ApprovalStatus.APPROVED.value,
    ApprovalStatus.REJECTED.value,
    ApprovalStatus.EXECUTED.value,
    ApprovalStatus.CANCELLED.value,
    ApprovalStatus.EXPIRED.value,
    ApprovalStatus.FAILED.value,
}


def _parse_iso_utc(raw: Any) -> datetime | None:
    if not raw:
        return None
    if isinstance(raw, datetime):
        return raw if raw.tzinfo is not None else raw.replace(tzinfo=timezone.utc)
    try:
        dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _is_expired(row: dict[str, Any], *, now: datetime | None = None) -> bool:
    exp = _parse_iso_utc(row.get("expires_at"))
    if exp is None:
        return False
    ref = now or datetime.now(timezone.utc)
    return exp <= ref


def _sanitize_execution_error(raw: Any) -> str:
    text = str(raw or "Tool execution failed").strip()
    if any(tok in text.lower() for tok in ("aiza", "sk-", "bearer ", "eyj", "password", "secret")):
        return "External provider execution failed (details redacted)."
    return text[:500]


def _resolve_provider_badge(row: dict[str, Any]) -> tuple[bool, str | None]:
    exec_result = row.get("execution_result")
    if isinstance(exec_result, dict) and exec_result:
        provider = exec_result.get("provider") or exec_result.get("calendar_provider")
        is_mock = bool(exec_result.get("is_mock") or exec_result.get("is_demo_event"))
        if provider is not None or "is_mock" in exec_result or "is_demo_event" in exec_result:
            return is_mock, str(provider) if provider else None
    action = str(row.get("action_type") or "")
    if action in {"check_calendar", "create_interview", "schedule_interview"}:
        adapter = get_calendar_adapter()
        is_mock = bool(getattr(adapter, "is_mock", True))
        return is_mock, str(getattr(adapter, "provider", "mock_calendar"))
    if action in {"send_email", "draft_outreach"}:
        adapter = get_email_adapter()
        is_mock = bool(getattr(adapter, "is_mock", True))
        return is_mock, str(getattr(adapter, "provider", "mock_email"))
    return False, None


class ApprovalService:
    """Manages pending approvals with strict expiry, hash integrity, RBAC, and controlled execution."""

    def __init__(self, supabase: SupabaseClient, audit: AuditService) -> None:
        self.supabase = supabase
        self.audit = audit

    async def _require_org_entity(
        self,
        *,
        organization_id: UUID,
        entity_type: str,
        entity_id: UUID,
    ) -> dict[str, Any]:
        table_map = {
            "candidate": TableName.CANDIDATES.value,
            "job": TableName.JOBS.value,
            "interview": TableName.INTERVIEW_EVENTS.value,
        }
        table = table_map.get(entity_type)
        if table is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Unsupported target entity type: {entity_type}",
            )
        rows = await self.supabase.select(
            table,
            select="*",
            filters={
                "id": f"eq.{entity_id}",
                "organization_id": f"eq.{organization_id}",
            },
            limit=1,
            use_service_role=True,
        )
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Target {entity_type} not found in active organization",
            )
        return rows[0]

    async def _mark_row_expired(
        self,
        *,
        organization_id: UUID,
        row: dict[str, Any],
        actor_id: UUID | None = None,
    ) -> dict[str, Any]:
        approval_id = row["id"]
        updated = await self.supabase.update(
            TableName.APPROVAL_REQUESTS.value,
            {
                "id": f"eq.{approval_id}",
                "organization_id": f"eq.{organization_id}",
                "status": f"eq.{ApprovalStatus.PENDING.value}",
            },
            {"status": ApprovalStatus.EXPIRED.value},
            returning=True,
            use_service_role=True,
        )
        await self.audit.record_safe(
            organization_id=organization_id,
            actor_id=actor_id,
            actor_type=ActorType.SYSTEM.value,
            action="approval.expired",
            entity_type="approval_request",
            entity_id=approval_id,
            details={"action_type": row.get("action_type"), "expires_at": row.get("expires_at")},
        )
        return updated[0] if updated else {**row, "status": ApprovalStatus.EXPIRED.value}

    async def _expire_overdue_rows(
        self,
        organization_id: UUID,
        rows: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        now = datetime.now(timezone.utc)
        out: list[dict[str, Any]] = []
        for row in rows:
            if row.get("status") == ApprovalStatus.PENDING.value and _is_expired(row, now=now):
                out.append(await self._mark_row_expired(organization_id=organization_id, row=row))
            else:
                out.append(row)
        return out

    async def _enrich_labels(
        self,
        organization_id: UUID,
        rows: list[dict[str, Any]],
    ) -> list[ApprovalRequestItem]:
        if not rows:
            return []
        candidate_ids = {
            str(r["target_entity_id"])
            for r in rows
            if r.get("target_entity_type") == "candidate" and r.get("target_entity_id")
        }
        job_ids = {
            str(r["target_entity_id"])
            for r in rows
            if r.get("target_entity_type") == "job" and r.get("target_entity_id")
        } | {str(r["job_id"]) for r in rows if r.get("job_id")}
        profile_ids = {
            str(r[col]) for r in rows for col in ("requested_by", "reviewed_by") if r.get(col)
        }

        labels: dict[tuple[str, str], str] = {}
        job_titles: dict[str, str] = {}
        profile_names: dict[str, str] = {}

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
            for row in cands:
                labels[("candidate", str(row["id"]))] = str(row.get("full_name") or "")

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
            for row in jobs:
                title = str(row.get("title") or "")
                labels[("job", str(row["id"]))] = title
                job_titles[str(row["id"])] = title

        if profile_ids:
            try:
                profiles = await self.supabase.select(
                    TableName.PROFILES.value,
                    select="id,full_name,email",
                    filters={"id": f"in.({','.join(sorted(profile_ids))})"},
                    limit=len(profile_ids),
                    use_service_role=True,
                )
                for p in profiles:
                    profile_names[str(p["id"])] = str(p.get("full_name") or p.get("email") or "")
            except Exception:
                logger.debug("Optional profile name enrichment skipped")

        items: list[ApprovalRequestItem] = []
        for row in rows:
            entity_type = str(row.get("target_entity_type") or "")
            entity_id = str(row.get("target_entity_id") or "")
            job_id_val = str(row.get("job_id") or "")
            is_mock, provider = _resolve_provider_badge(row)
            payload_data = {
                **row,
                "target_label": labels.get((entity_type, entity_id)),
                "job_title": job_titles.get(job_id_val) if job_id_val else None,
                "requester_name": profile_names.get(str(row.get("requested_by") or "")) or None,
                "reviewer_name": profile_names.get(str(row.get("reviewed_by") or "")) or None,
                "execution_result": row.get("execution_result") if isinstance(row.get("execution_result"), dict) else {},
                "is_mock_provider": is_mock,
                "provider": provider,
            }
            items.append(ApprovalRequestItem.model_validate(payload_data))
        return items

    async def _load_audit_history(
        self,
        organization_id: UUID,
        approval_id: UUID,
    ) -> list[ApprovalAuditEntry]:
        try:
            rows = await self.supabase.select(
                TableName.AUDIT_LOGS.value,
                select="id,action,actor_id,actor_type,details,created_at",
                filters={
                    "organization_id": f"eq.{organization_id}",
                    "entity_id": f"eq.{approval_id}",
                },
                order="created_at.asc",
                limit=50,
                use_service_role=True,
            )
        except Exception:
            return []
        return [
            ApprovalAuditEntry(
                id=r.get("id"),
                action=str(r.get("action") or ""),
                actor_id=r.get("actor_id"),
                actor_type=str(r.get("actor_type") or "user"),
                details=r.get("details") if isinstance(r.get("details"), dict) else {},
                created_at=r.get("created_at"),
            )
            for r in rows
        ]

    async def list_approvals(
        self,
        current_user: CurrentUser,
        *,
        status_filter: str | None = None,
        action_type: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> ApprovalListResponse:
        org_id = current_user.organization_id
        assert org_id is not None
        filters: dict[str, str] = {"organization_id": f"eq.{org_id}"}
        if status_filter:
            filters["status"] = f"eq.{status_filter}"
        if action_type:
            filters["action_type"] = f"eq.{action_type}"

        offset = (page - 1) * page_size
        total = await self.supabase.count(
            TableName.APPROVAL_REQUESTS.value,
            filters=filters,
            use_service_role=True,
        )
        rows = await self.supabase.select(
            TableName.APPROVAL_REQUESTS.value,
            select="*",
            filters=filters,
            order="created_at.desc",
            limit=page_size,
            offset=offset,
            use_service_role=True,
        )
        rows = await self._expire_overdue_rows(org_id, rows)
        if status_filter == ApprovalStatus.PENDING.value:
            expired_now = sum(1 for r in rows if r.get("status") == ApprovalStatus.EXPIRED.value)
            rows = [r for r in rows if r.get("status") == ApprovalStatus.PENDING.value]
            total = max(len(rows), total - expired_now)
        items = await self._enrich_labels(org_id, rows)
        return ApprovalListResponse(items=items, total=total, page=page, page_size=page_size)

    async def get_approval(self, current_user: CurrentUser, approval_id: UUID) -> ApprovalDetailResponse:
        org_id = current_user.organization_id
        assert org_id is not None
        rows = await self.supabase.select(
            TableName.APPROVAL_REQUESTS.value,
            select="*",
            filters={"id": f"eq.{approval_id}", "organization_id": f"eq.{org_id}"},
            limit=1,
            use_service_role=True,
        )
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Approval request not found",
            )
        rows = await self._expire_overdue_rows(org_id, rows)
        item = (await self._enrich_labels(org_id, rows))[0]
        audit_history = await self._load_audit_history(org_id, approval_id)
        return ApprovalDetailResponse(**item.model_dump(exclude={"audit_history"}), audit_history=audit_history)

    async def create_approval(
        self,
        current_user: CurrentUser,
        payload: ApprovalCreateRequest,
    ) -> ApprovalRequestItem:
        org_id = current_user.organization_id
        assert org_id is not None
        target_row = await self._require_org_entity(
            organization_id=org_id,
            entity_type=payload.target_entity_type,
            entity_id=payload.target_entity_id,
        )

        # Ensure any referenced job_id inside payload or top-level belongs to this org.
        resolved_job_id = payload.job_id or (
            UUID(str(payload.payload["job_id"])) if payload.payload.get("job_id") else None
        )
        if resolved_job_id is not None:
            await self._require_org_entity(
                organization_id=org_id,
                entity_type="job",
                entity_id=resolved_job_id,
            )

        proposed_start = payload.proposed_start
        proposed_end = payload.proposed_end
        if payload.action_type in {"schedule_interview", "create_interview"}:
            start_raw = payload.payload.get("scheduled_start") or (
                proposed_start.isoformat() if proposed_start else None
            )
            end_raw = payload.payload.get("scheduled_end") or (
                proposed_end.isoformat() if proposed_end else None
            )
            if not start_raw or not end_raw:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="schedule_interview payload requires scheduled_start and scheduled_end",
                )
            start_dt = datetime.fromisoformat(str(start_raw).replace("Z", "+00:00"))
            end_dt = datetime.fromisoformat(str(end_raw).replace("Z", "+00:00"))
            if end_dt <= start_dt:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="scheduled_end must be after scheduled_start",
                )
            proposed_start = start_dt
            proposed_end = end_dt

        recipient = payload.recipient or (
            str(target_row.get("email")) if payload.target_entity_type == "candidate" and target_row.get("email") else None
        )
        expires_at = datetime.now(timezone.utc) + timedelta(hours=payload.expires_in_hours)
        stored_payload = dict(payload.payload)
        payload_hash = compute_approval_payload_hash(
            action_type=payload.action_type,
            target_entity_type=payload.target_entity_type,
            target_entity_id=payload.target_entity_id,
            payload=stored_payload,
        )

        # Reject duplicate identical active pending requests to prevent spam/confusion.
        existing_dupes = await self.supabase.select(
            TableName.APPROVAL_REQUESTS.value,
            select="id,expires_at,status",
            filters={
                "organization_id": f"eq.{org_id}",
                "action_type": f"eq.{payload.action_type}",
                "target_entity_id": f"eq.{payload.target_entity_id}",
                "payload_hash": f"eq.{payload_hash}",
                "status": f"eq.{ApprovalStatus.PENDING.value}",
            },
            limit=5,
            use_service_role=True,
        )
        if any(not _is_expired(d) for d in existing_dupes):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An identical pending approval request already exists",
            )

        inserted = await self.supabase.insert(
            TableName.APPROVAL_REQUESTS.value,
            {
                "organization_id": str(org_id),
                "action_type": payload.action_type,
                "target_entity_type": payload.target_entity_type,
                "target_entity_id": str(payload.target_entity_id),
                "job_id": str(resolved_job_id) if resolved_job_id else None,
                "recipient": recipient,
                "proposed_start": proposed_start.isoformat() if proposed_start else None,
                "proposed_end": proposed_end.isoformat() if proposed_end else None,
                "expires_at": expires_at.isoformat(),
                "payload_hash": payload_hash,
                "payload": stored_payload,
                "rationale": payload.rationale,
                "status": ApprovalStatus.PENDING.value,
                "execution_result": {},
                "requested_by": str(current_user.user_id),
            },
            returning=True,
            use_service_role=True,
        )
        record = inserted[0]
        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="approval.created",
            entity_type="approval_request",
            entity_id=record["id"],
            details={
                "action_type": payload.action_type,
                "target_entity_id": str(payload.target_entity_id),
                "expires_at": expires_at.isoformat(),
            },
        )
        return (await self._enrich_labels(org_id, [record]))[0]

    async def decide_approval(
        self,
        current_user: CurrentUser,
        approval_id: UUID,
        payload: ApprovalDecisionRequest,
    ) -> ApprovalRequestItem:
        org_id = current_user.organization_id
        assert org_id is not None

        # Defense-in-depth RBAC check even if service called directly without route guard.
        if not has_permission(current_user.role, "approvals", "review"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions to review approval requests",
            )

        existing = await self.supabase.select(
            TableName.APPROVAL_REQUESTS.value,
            select="*",
            filters={"id": f"eq.{approval_id}", "organization_id": f"eq.{org_id}"},
            limit=1,
            use_service_role=True,
        )
        if not existing:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Approval request not found",
            )
        row = existing[0]

        if row.get("status") != ApprovalStatus.PENDING.value:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Approval request is already '{row.get('status')}' and cannot be decided again",
            )

        if _is_expired(row):
            await self._mark_row_expired(
                organization_id=org_id,
                row=row,
                actor_id=current_user.user_id,
            )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Approval request has expired and cannot be executed",
            )

        # Verify expected action_type and payload SHA-256 hash integrity before any execution.
        if payload.expected_action_type and payload.expected_action_type != row.get("action_type"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Approval action_type does not match expected action",
            )

        stored_hash = row.get("payload_hash")
        recomputed_hash = compute_approval_payload_hash(
            action_type=str(row.get("action_type") or ""),
            target_entity_type=str(row.get("target_entity_type") or ""),
            target_entity_id=row.get("target_entity_id"),
            payload=row.get("payload") if isinstance(row.get("payload"), dict) else {},
        )
        if not stored_hash or stored_hash != recomputed_hash:
            await self.audit.record_safe(
                organization_id=org_id,
                actor_id=current_user.user_id,
                actor_type=ActorType.SYSTEM.value,
                action="approval.tamper_detected",
                entity_type="approval_request",
                entity_id=approval_id,
                details={
                    "action_type": row.get("action_type"),
                    "reason": "missing_payload_hash" if not stored_hash else "hash_mismatch",
                },
            )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Approval payload integrity check failed; execution blocked",
            )
        if payload.expected_payload_hash and payload.expected_payload_hash != stored_hash:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Approval payload hash mismatch; execution blocked",
            )

        now_iso = datetime.now(timezone.utc).isoformat()
        effective_notes = (
            (payload.rejection_reason or payload.review_notes or "").strip()
            if payload.decision == ApprovalStatus.REJECTED.value
            else payload.review_notes
        )
        if payload.decision == ApprovalStatus.REJECTED.value and not effective_notes:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="rejection_reason or review_notes is required when rejecting an approval request",
            )
        # Atomic conditional update pinned to status=pending AND verified payload_hash closes TOCTOU swaps.
        updated_rows = await self.supabase.update(
            TableName.APPROVAL_REQUESTS.value,
            {
                "id": f"eq.{approval_id}",
                "organization_id": f"eq.{org_id}",
                "status": f"eq.{ApprovalStatus.PENDING.value}",
                "payload_hash": f"eq.{stored_hash}",
            },
            {
                "status": payload.decision,
                "reviewed_by": str(current_user.user_id),
                "reviewed_at": now_iso,
                "review_notes": effective_notes,
            },
            returning=True,
            use_service_role=True,
        )
        if not updated_rows:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Approval request was already decided or modified",
            )
        current_row = updated_rows[0]
        # Re-verify hash on the committed row before executing any external/stateful action.
        post_hash = compute_approval_payload_hash(
            action_type=str(current_row.get("action_type") or ""),
            target_entity_type=str(current_row.get("target_entity_type") or ""),
            target_entity_id=current_row.get("target_entity_id"),
            payload=current_row.get("payload") if isinstance(current_row.get("payload"), dict) else {},
        )
        if post_hash != stored_hash:
            await self.audit.record_safe(
                organization_id=org_id,
                actor_id=current_user.user_id,
                actor_type=ActorType.SYSTEM.value,
                action="approval.tamper_detected",
                entity_type="approval_request",
                entity_id=approval_id,
                details={"action_type": current_row.get("action_type"), "reason": "post_update_mismatch"},
            )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Approval payload changed during review; execution blocked",
            )

        if payload.decision == ApprovalStatus.APPROVED.value:
            await self.audit.record_safe(
                organization_id=org_id,
                actor_id=current_user.user_id,
                actor_type=ActorType.USER.value,
                action="approval.approved",
                entity_type="approval_request",
                entity_id=approval_id,
                details={"action_type": current_row.get("action_type"), "review_notes": effective_notes},
            )
            current_row = await self._execute_approved_action(
                current_user=current_user,
                approval_row=current_row,
            )
        else:
            await self.audit.record_safe(
                organization_id=org_id,
                actor_id=current_user.user_id,
                actor_type=ActorType.USER.value,
                action="approval.rejected",
                entity_type="approval_request",
                entity_id=approval_id,
                details={
                    "action_type": current_row.get("action_type"),
                    "rejection_reason": effective_notes,
                },
            )
        return (await self._enrich_labels(org_id, [current_row]))[0]

    async def _execute_approved_action(
        self,
        *,
        current_user: CurrentUser,
        approval_row: dict[str, Any],
    ) -> dict[str, Any]:
        org_id = current_user.organization_id
        assert org_id is not None
        approval_id = UUID(str(approval_row["id"]))
        action_type = str(approval_row.get("action_type") or "")
        tool_input: dict[str, Any] = dict(approval_row.get("payload") or {})
        tool_input["organization_id"] = str(org_id)
        tool_input["approval_request_id"] = str(approval_id)
        tool_input["actor_id"] = str(current_user.user_id)
        if approval_row.get("target_entity_type") == "candidate" and approval_row.get("target_entity_id"):
            tool_input.setdefault("candidate_id", str(approval_row["target_entity_id"]))

        from app.tools.recruitment_tools import execute_approved_agent_tool, redact_for_logs

        log_tool_input = redact_for_logs(tool_input)
        started = time.perf_counter()
        result_status = "failed"
        result_output: dict[str, Any] = {}
        result_error: str | None = None

        try:
            forbidden = contains_protected_attribute_keys(tool_input)
            if forbidden:
                raise ValueError(f"Protected attributes prohibited: {', '.join(forbidden)}")
            if action_type in {"check_calendar", "create_interview", "send_email"}:
                result = await execute_approved_agent_tool(
                    supabase=self.supabase,
                    action_type=action_type,
                    tool_input=tool_input,
                    actor_role=current_user.role or "",
                    organization_id=org_id,
                    actor_id=current_user.user_id,
                    approval_request_id=approval_id,
                )
            else:
                registry = build_default_tool_registry(supabase=self.supabase)
                result = await registry.invoke(
                    tool_name=action_type,
                    tool_input=tool_input,
                    actor_role=current_user.role or "",
                    approved=True,
                    approval_request_id=approval_id,
                )
            result_status = result.status
            result_output = result.output or {}
            result_error = result.error
        except ProviderError as exc:
            result_status = "failed"
            result_output = {"provider": exc.provider, "code": exc.code, "status_code": exc.status_code}
            result_error = _sanitize_execution_error(f"{exc.provider} error: {exc.code}")
        except Exception as exc:
            result_status = "failed"
            result_output = {"error_type": type(exc).__name__}
            result_error = _sanitize_execution_error(exc)

        latency_ms = max(0, int((time.perf_counter() - started) * 1000))

        agent_run_rows = await self.supabase.insert(
            TableName.AGENT_RUNS.value,
            {
                "organization_id": str(org_id),
                "user_id": str(current_user.user_id),
                "workflow_name": f"approval_execute:{action_type}",
                "input_summary": f"Approved request {approval_id}",
                "output_summary": f"Tool {action_type} ended with status={result_status}",
                "status": (
                    AgentRunStatus.COMPLETED.value
                    if result_status == "completed"
                    else AgentRunStatus.FAILED.value
                ),
                "latency_ms": latency_ms,
                "token_usage": {},
            },
            returning=True,
            use_service_role=True,
        )
        if agent_run_rows:
            await self.supabase.insert(
                TableName.AGENT_TOOL_LOGS.value,
                {
                    "organization_id": str(org_id),
                    "agent_run_id": str(agent_run_rows[0]["id"]),
                    "tool_name": action_type,
                    "tool_input": log_tool_input,
                    "tool_output": result_output or ({"error": result_error} if result_error else {}),
                    "status": (
                        ToolLogStatus.COMPLETED.value
                        if result_status == "completed"
                        else ToolLogStatus.BLOCKED.value
                        if result_status == "blocked"
                        else ToolLogStatus.FAILED.value
                    ),
                    "requires_approval": True,
                    "approval_request_id": str(approval_id),
                    "duration_ms": latency_ms,
                },
                returning=False,
                use_service_role=True,
            )

        now_iso = datetime.now(timezone.utc).isoformat()
        if result_status != "completed":
            safe_error = _sanitize_execution_error(result_error or f"Tool ended with status '{result_status}'")
            failed_rows = await self.supabase.update(
                TableName.APPROVAL_REQUESTS.value,
                {"id": f"eq.{approval_id}", "organization_id": f"eq.{org_id}"},
                {
                    "status": ApprovalStatus.FAILED.value,
                    "execution_error": safe_error,
                    "execution_result": result_output,
                    "executed_at": now_iso,
                },
                returning=True,
                use_service_role=True,
            )
            await self.audit.record_safe(
                organization_id=org_id,
                actor_id=current_user.user_id,
                actor_type=ActorType.SYSTEM.value,
                action="approval.execution_failed",
                entity_type="approval_request",
                entity_id=approval_id,
                details={"action_type": action_type, "error": safe_error},
            )
            return failed_rows[0] if failed_rows else {
                **approval_row,
                "status": ApprovalStatus.FAILED.value,
                "execution_error": safe_error,
                "execution_result": result_output,
                "executed_at": now_iso,
            }

        executed_rows = await self.supabase.update(
            TableName.APPROVAL_REQUESTS.value,
            {"id": f"eq.{approval_id}", "organization_id": f"eq.{org_id}"},
            {
                "status": ApprovalStatus.EXECUTED.value,
                "execution_result": result_output,
                "execution_error": None,
                "executed_at": now_iso,
            },
            returning=True,
            use_service_role=True,
        )
        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.SYSTEM.value,
            action="approval.executed",
            entity_type="approval_request",
            entity_id=approval_id,
            details={
                "action_type": action_type,
                "is_mock": bool(result_output.get("is_mock") or result_output.get("is_demo_event")),
                "provider": result_output.get("provider") or result_output.get("calendar_provider"),
            },
        )
        return executed_rows[0] if executed_rows else {
            **approval_row,
            "status": ApprovalStatus.EXECUTED.value,
            "execution_result": result_output,
            "executed_at": now_iso,
        }

    async def cancel_approval(
        self,
        current_user: CurrentUser,
        approval_id: UUID,
    ) -> ApprovalRequestItem:
        org_id = current_user.organization_id
        assert org_id is not None

        existing = await self.supabase.select(
            TableName.APPROVAL_REQUESTS.value,
            select="*",
            filters={"id": f"eq.{approval_id}", "organization_id": f"eq.{org_id}"},
            limit=1,
            use_service_role=True,
        )
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Approval request not found")
        if existing[0].get("status") != ApprovalStatus.PENDING.value:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Only pending approval requests can be cancelled",
            )
        if _is_expired(existing[0]):
            await self._mark_row_expired(
                organization_id=org_id,
                row=existing[0],
                actor_id=current_user.user_id,
            )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Approval request has already expired",
            )

        updated = await self.supabase.update(
            TableName.APPROVAL_REQUESTS.value,
            {
                "id": f"eq.{approval_id}",
                "organization_id": f"eq.{org_id}",
                "status": f"eq.{ApprovalStatus.PENDING.value}",
            },
            {"status": ApprovalStatus.CANCELLED.value},
            returning=True,
            use_service_role=True,
        )
        if not updated:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Approval request is no longer pending",
            )
        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="approval.cancelled",
            entity_type="approval_request",
            entity_id=approval_id,
        )
        return (await self._enrich_labels(org_id, updated))[0]
