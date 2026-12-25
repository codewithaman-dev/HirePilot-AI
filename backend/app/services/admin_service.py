"""Service layer for Phase 11 platform Super Admin console (/api/v1/admin/*)."""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime, timezone
import logging
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status

from app.core.config import Settings
from app.core.monitoring import get_monitoring_status
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient, SupabaseRequestError
from app.models.entities import TableName
from app.schemas.admin import (
    AdminAgentLogListResponse,
    AdminAgentRunItem,
    AdminAiMonitoringResponse,
    AdminAuditLogItem,
    AdminAuditLogListResponse,
    AdminErrorBucketItem,
    AdminOrgCandidateSummary,
    AdminOrgDetailResponse,
    AdminOrgItem,
    AdminOrgJobSummary,
    AdminOrgListResponse,
    AdminOrgMemberSummary,
    AdminOrgStatusUpdateRequest,
    AdminOverviewResponse,
    AdminPlatformSettingsResponse,
    AdminPlatformSettingsUpdateRequest,
    AdminTimeSeriesPoint,
    AdminToolCallItem,
    AdminToolFrequencyItem,
    AdminUserDetailResponse,
    AdminUserItem,
    AdminUserListResponse,
    AdminUserMembershipSummary,
    AdminUserRoleUpdateRequest,
    AdminUserStatusUpdateRequest,
)
from app.tools.adapters import get_calendar_adapter, get_email_adapter
from app.tools.recruitment_tools import redact_for_logs

logger = logging.getLogger(__name__)

PLATFORM_AUDIT_TABLE = "platform_audit_logs"
PLATFORM_SETTINGS_TABLE = "platform_settings"
_DEFAULT_FEATURE_FLAGS = {
    "rag_assistant": True,
    "ai_matching": True,
    "interview_scheduling": True,
    "evaluations": True,
}


def _safe_int(value: Any) -> int | None:
    if value is None:
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _safe_float(value: Any) -> float | None:
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


_SECRET_TEXT_TOKENS: tuple[str, ...] = (
    "aiza",
    "sk-",
    "bearer ",
    "eyj",
    "password",
    "secret",
    "api_key",
    "api-key",
    "x-api-key",
    "refresh_token",
    "access_token",
    "service_role",
)


def _redact_error_text(raw: Any) -> str | None:
    if not raw:
        return None
    text = str(raw).strip()
    if not text:
        return None
    low = text.lower()
    if any(tok in low for tok in _SECRET_TEXT_TOKENS):
        return "[redacted]"
    return str(redact_for_logs(text))


def _day_key(raw: Any) -> str | None:
    if not raw:
        return None
    text = str(raw).strip()
    if len(text) >= 10 and text[4] == "-" and text[7] == "-":
        return text[:10]
    return None


def _group_daily(rows: list[dict[str, Any]], *, max_days: int = 30) -> list[AdminTimeSeriesPoint]:
    counts: Counter[str] = Counter()
    for row in rows:
        day = _day_key(row.get("created_at"))
        if day:
            counts[day] += 1
    ordered = sorted(counts.items())[-max_days:]
    return [AdminTimeSeriesPoint(date=day, count=cnt) for day, cnt in ordered]


def _safe_list_filter_contains(haystack: str | None, needle: str) -> bool:
    return needle in str(haystack or "").lower()


def _redact_audit_details(details: dict[str, Any]) -> dict[str, Any]:
    cleaned = redact_for_logs(details)
    if "reason" in cleaned and cleaned["reason"] is not None:
        cleaned["reason"] = _redact_error_text(details.get("reason"))
    return cleaned


def _normalize_platform_audit(row: dict[str, Any]) -> AdminAuditLogItem:
    details = row.get("details") if isinstance(row.get("details"), dict) else {}
    outcome = str(row.get("outcome") or "success")
    if outcome not in {"success", "failure", "denied"}:
        outcome = "success"
    return AdminAuditLogItem(
        id=str(row["id"]),
        scope="platform",
        organization_id=UUID(str(row["organization_id"])) if row.get("organization_id") else None,
        actor_id=UUID(str(row["actor_id"])) if row.get("actor_id") else None,
        actor_email=row.get("actor_email"),
        action=str(row.get("action") or ""),
        target_type=str(row.get("target_type") or ""),
        target_id=str(row["target_id"]) if row.get("target_id") is not None else None,
        outcome=outcome,  # type: ignore[arg-type]
        details=_redact_audit_details(details),
        created_at=row.get("created_at"),
    )


def _normalize_org_audit(row: dict[str, Any]) -> AdminAuditLogItem:
    details = row.get("details") if isinstance(row.get("details"), dict) else {}
    return AdminAuditLogItem(
        id=str(row["id"]),
        scope="organization",
        organization_id=UUID(str(row["organization_id"])) if row.get("organization_id") else None,
        actor_id=UUID(str(row["actor_id"])) if row.get("actor_id") else None,
        actor_email=None,
        action=str(row.get("action") or ""),
        target_type=str(row.get("entity_type") or "entity"),
        target_id=str(row["entity_id"]) if row.get("entity_id") is not None else None,
        outcome="success",
        details=redact_for_logs(details),
        created_at=row.get("created_at"),
    )


class AdminService:
    """Platform-wide Super Admin operations backed by Supabase service_role."""

    def __init__(self, *, supabase: SupabaseClient, settings: Settings) -> None:
        self.supabase = supabase
        self.settings = settings

    async def _safe_select(
        self,
        table: str,
        *,
        select: str = "*",
        filters: dict[str, str] | None = None,
        order: str | None = None,
        limit: int = 1000,
        offset: int = 0,
    ) -> list[dict[str, Any]]:
        try:
            return await self.supabase.select(
                table,
                select=select,
                filters=filters,
                order=order,
                limit=limit,
                offset=offset,
                use_service_role=True,
            )
        except SupabaseRequestError as exc:
            if exc.status_code in {400, 404}:
                logger.debug("Admin optional table/column read skipped for %s (%s)", table, exc.status_code)
                return []
            raise

    async def _safe_count(self, table: str, *, filters: dict[str, str] | None = None) -> int:
        try:
            return await self.supabase.count(table, filters=filters, use_service_role=True)
        except SupabaseRequestError as exc:
            if exc.status_code in {400, 404}:
                return 0
            raise

    async def _record_platform_audit(
        self,
        *,
        admin_user: CurrentUser,
        action: str,
        target_type: str,
        target_id: str | None = None,
        organization_id: UUID | None = None,
        outcome: str = "success",
        details: dict[str, Any] | None = None,
    ) -> None:
        try:
            await self.supabase.insert(
                PLATFORM_AUDIT_TABLE,
                {
                    "organization_id": str(organization_id) if organization_id else None,
                    "actor_id": str(admin_user.user_id),
                    "actor_email": admin_user.email,
                    "action": action,
                    "target_type": target_type,
                    "target_id": target_id,
                    "outcome": outcome,
                    "details": _redact_audit_details(details or {}),
                },
                returning=False,
                use_service_role=True,
            )
        except SupabaseRequestError as exc:
            logger.warning("platform_audit_logs insert skipped (%s) for action=%s", exc.status_code, action)

    def _compute_integrations_status(self) -> dict[str, bool]:
        cal_adapter = get_calendar_adapter(settings=self.settings)
        email_adapter = get_email_adapter(settings=self.settings)
        mon = get_monitoring_status(self.settings)
        return {
            "supabase": bool(self.settings.is_supabase_admin_configured),
            "gemini": bool(self.settings.is_gemini_configured),
            "google_calendar": not bool(getattr(cal_adapter, "is_mock", True)),
            "resend": not bool(getattr(email_adapter, "is_mock", True)),
            "sentry": bool(mon.get("sentry_active")),
        }

    # ------------------------------------------------------------------
    # Overview
    # ------------------------------------------------------------------

    async def get_overview(self) -> AdminOverviewResponse:
        profiles = await self._safe_select(TableName.PROFILES.value, select="id,created_at", limit=1000)
        orgs = await self._safe_select(TableName.ORGANIZATIONS.value, select="id,status,created_at", limit=1000)
        if not orgs:
            orgs = await self._safe_select(TableName.ORGANIZATIONS.value, select="id,created_at", limit=1000)
        total_users = await self._safe_count(TableName.PROFILES.value)
        total_organizations = await self._safe_count(TableName.ORGANIZATIONS.value)
        total_candidates = await self._safe_count(TableName.CANDIDATES.value)
        total_resumes = await self._safe_count(TableName.RESUMES.value)
        total_jobs = await self._safe_count(TableName.JOBS.value)
        total_interviews = await self._safe_count(TableName.INTERVIEW_EVENTS.value)
        pending_approvals = await self._safe_count(
            TableName.APPROVAL_REQUESTS.value,
            filters={"status": "eq.pending"},
        )
        agent_runs = await self._safe_select(
            TableName.AGENT_RUNS.value,
            select="id,created_at",
            order="created_at.desc",
            limit=1000,
        )
        total_agent_runs = await self._safe_count(TableName.AGENT_RUNS.value)

        eval_runs = await self._safe_select(
            TableName.EVALUATION_RUNS.value,
            select="id,pass_rate,created_at",
            order="created_at.desc",
            limit=500,
        )
        rates = [_safe_float(r.get("pass_rate")) for r in eval_runs if _safe_float(r.get("pass_rate")) is not None]
        avg_eval_pass_rate = round(sum(rates) / len(rates), 2) if rates else None

        active_orgs = await self._safe_count(
            TableName.ORGANIZATIONS.value,
            filters={"status": "eq.active"},
        )
        if active_orgs == 0 and total_organizations > 0 and all("status" not in o for o in orgs):
            active_orgs = total_organizations

        platform_audits = await self._safe_select(
            PLATFORM_AUDIT_TABLE,
            select="*",
            order="created_at.desc",
            limit=20,
        )
        org_audits = await self._safe_select(
            TableName.AUDIT_LOGS.value,
            select="*",
            order="created_at.desc",
            limit=20,
        )
        recent_items = [
            *[_normalize_platform_audit(r) for r in platform_audits],
            *[_normalize_org_audit(r) for r in org_audits],
        ]
        recent_items.sort(
            key=lambda x: str(x.created_at or ""),
            reverse=True,
        )
        activity_rows = [*agent_runs, *org_audits, *platform_audits]

        return AdminOverviewResponse(
            total_users=total_users,
            total_organizations=total_organizations,
            active_organizations=active_orgs,
            total_candidates=total_candidates,
            total_resumes=total_resumes,
            total_jobs=total_jobs,
            total_agent_runs=total_agent_runs,
            total_interviews=total_interviews,
            pending_approvals=pending_approvals,
            avg_eval_pass_rate=avg_eval_pass_rate,
            user_growth=_group_daily(profiles),
            org_growth=_group_daily(orgs),
            agent_usage=_group_daily(agent_runs),
            platform_activity=_group_daily(activity_rows),
            recent_activity=recent_items[:15],
        )

    # ------------------------------------------------------------------
    # Users
    # ------------------------------------------------------------------

    async def list_users(
        self,
        *,
        search: str | None = None,
        account_status: str | None = None,
        is_super_admin: bool | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> AdminUserListResponse:
        profiles = await self._safe_select(
            TableName.PROFILES.value,
            select="*",
            order="created_at.desc",
            limit=1000,
        )
        memberships = await self._safe_select(
            TableName.ORGANIZATION_MEMBERS.value,
            select="organization_id,user_id,role,status,created_at",
            limit=2000,
        )
        orgs = await self._safe_select(TableName.ORGANIZATIONS.value, select="id,name", limit=1000)
        org_names = {str(o["id"]): str(o.get("name") or "") for o in orgs}

        mem_by_user: dict[str, list[AdminUserMembershipSummary]] = defaultdict(list)
        for m in memberships:
            uid = str(m.get("user_id") or "")
            oid = str(m.get("organization_id") or "")
            if not uid or not oid:
                continue
            mem_by_user[uid].append(
                AdminUserMembershipSummary(
                    organization_id=UUID(oid),
                    organization_name=org_names.get(oid) or None,
                    role=str(m.get("role") or "viewer"),
                    status=str(m.get("status") or "active"),
                    created_at=m.get("created_at"),
                )
            )

        allowlist = self.settings.super_admin_email_set
        items: list[AdminUserItem] = []
        needle = (search or "").strip().lower()
        for p in profiles:
            uid = str(p["id"])
            email = str(p.get("email") or "").strip().lower()
            is_sa = bool(p.get("is_super_admin")) or (bool(email) and email in allowlist)
            st = str(p.get("account_status") or "active")
            if st not in {"active", "suspended"}:
                st = "active"
            if account_status and st != account_status:
                continue
            if is_super_admin is not None and is_sa != is_super_admin:
                continue
            if needle and not (
                _safe_list_filter_contains(p.get("email"), needle)
                or _safe_list_filter_contains(p.get("full_name"), needle)
            ):
                continue
            user_mems = mem_by_user.get(uid, [])
            items.append(
                AdminUserItem(
                    id=UUID(uid),
                    email=p.get("email"),
                    full_name=p.get("full_name"),
                    is_super_admin=is_sa,
                    account_status=st,  # type: ignore[arg-type]
                    onboarding_completed=bool(p.get("onboarding_completed")),
                    organization_count=len(user_mems),
                    memberships=user_mems,
                    created_at=p.get("created_at"),
                    last_active_at=p.get("last_active_at"),
                )
            )

        total = len(items)
        offset = (page - 1) * page_size
        return AdminUserListResponse(
            items=items[offset : offset + page_size],
            total=total,
            page=page,
            page_size=page_size,
        )

    async def get_user_detail(self, user_id: UUID) -> AdminUserDetailResponse:
        rows = await self._safe_select(
            TableName.PROFILES.value,
            select="*",
            filters={"id": f"eq.{user_id}"},
            limit=1,
        )
        if not rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        p = rows[0]
        memberships = await self._safe_select(
            TableName.ORGANIZATION_MEMBERS.value,
            select="organization_id,user_id,role,status,created_at",
            filters={"user_id": f"eq.{user_id}"},
            limit=100,
        )
        orgs = await self._safe_select(TableName.ORGANIZATIONS.value, select="id,name", limit=1000)
        org_names = {str(o["id"]): str(o.get("name") or "") for o in orgs}
        user_mems = [
            AdminUserMembershipSummary(
                organization_id=UUID(str(m["organization_id"])),
                organization_name=org_names.get(str(m["organization_id"])) or None,
                role=str(m.get("role") or "viewer"),
                status=str(m.get("status") or "active"),
                created_at=m.get("created_at"),
            )
            for m in memberships
        ]
        platform_audits = await self._safe_select(
            PLATFORM_AUDIT_TABLE,
            select="*",
            filters={"target_id": f"eq.{user_id}"},
            order="created_at.desc",
            limit=20,
        )
        email = str(p.get("email") or "").strip().lower()
        is_sa = bool(p.get("is_super_admin")) or (bool(email) and email in self.settings.super_admin_email_set)
        st = str(p.get("account_status") or "active")
        if st not in {"active", "suspended"}:
            st = "active"
        return AdminUserDetailResponse(
            id=UUID(str(p["id"])),
            email=p.get("email"),
            full_name=p.get("full_name"),
            is_super_admin=is_sa,
            account_status=st,  # type: ignore[arg-type]
            onboarding_completed=bool(p.get("onboarding_completed")),
            organization_count=len(user_mems),
            memberships=user_mems,
            role_in_organization=p.get("role_in_organization"),
            default_organization_id=(
                UUID(str(p["default_organization_id"])) if p.get("default_organization_id") else None
            ),
            recent_audit=[_normalize_platform_audit(r) for r in platform_audits],
            created_at=p.get("created_at"),
            last_active_at=p.get("last_active_at"),
        )

    async def update_user_status(
        self,
        admin_user: CurrentUser,
        user_id: UUID,
        payload: AdminUserStatusUpdateRequest,
    ) -> AdminUserDetailResponse:
        if payload.status == "suspended" and str(user_id) == str(admin_user.user_id):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Super admins cannot suspend their own account",
            )
        rows = await self._safe_select(
            TableName.PROFILES.value,
            select="id,email",
            filters={"id": f"eq.{user_id}"},
            limit=1,
        )
        if not rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        try:
            await self.supabase.update(
                TableName.PROFILES.value,
                filters={"id": f"eq.{user_id}"},
                payload={"account_status": payload.status},
                returning=True,
                use_service_role=True,
            )
        except SupabaseRequestError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Account status update requires migration 009_phase11_super_admin.sql",
            ) from exc

        await self._record_platform_audit(
            admin_user=admin_user,
            action="admin.user_status_changed",
            target_type="user",
            target_id=str(user_id),
            details={"new_status": payload.status, "reason": payload.reason},
        )
        return await self.get_user_detail(user_id)

    async def update_user_org_role(
        self,
        admin_user: CurrentUser,
        user_id: UUID,
        payload: AdminUserRoleUpdateRequest,
    ) -> AdminUserDetailResponse:
        memberships = await self._safe_select(
            TableName.ORGANIZATION_MEMBERS.value,
            select="id,role",
            filters={
                "user_id": f"eq.{user_id}",
                "organization_id": f"eq.{payload.organization_id}",
            },
            limit=1,
        )
        if not memberships:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Organization membership not found for user",
            )
        prev_role = str(memberships[0].get("role") or "")
        try:
            await self.supabase.update(
                TableName.ORGANIZATION_MEMBERS.value,
                filters={
                    "user_id": f"eq.{user_id}",
                    "organization_id": f"eq.{payload.organization_id}",
                },
                payload={"role": payload.role},
                returning=True,
                use_service_role=True,
            )
        except SupabaseRequestError as exc:
            if exc.status_code == 400 and "last active owner" in str(exc).lower():
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Cannot demote the last active organization owner",
                ) from exc
            raise
        await self._record_platform_audit(
            admin_user=admin_user,
            action="admin.user_role_changed",
            target_type="user",
            target_id=str(user_id),
            organization_id=payload.organization_id,
            details={"previous_role": prev_role, "new_role": payload.role},
        )
        return await self.get_user_detail(user_id)

    # ------------------------------------------------------------------
    # Organizations
    # ------------------------------------------------------------------

    async def list_organizations(
        self,
        *,
        search: str | None = None,
        org_status: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> AdminOrgListResponse:
        orgs = await self._safe_select(
            TableName.ORGANIZATIONS.value,
            select="*",
            order="created_at.desc",
            limit=1000,
        )
        members = await self._safe_select(TableName.ORGANIZATION_MEMBERS.value, select="organization_id", limit=5000)
        candidates = await self._safe_select(TableName.CANDIDATES.value, select="organization_id", limit=5000)
        resumes = await self._safe_select(TableName.RESUMES.value, select="organization_id", limit=5000)
        jobs = await self._safe_select(TableName.JOBS.value, select="organization_id", limit=5000)
        agent_runs = await self._safe_select(TableName.AGENT_RUNS.value, select="organization_id", limit=5000)

        m_cnt = Counter(str(r.get("organization_id")) for r in members)
        c_cnt = Counter(str(r.get("organization_id")) for r in candidates)
        r_cnt = Counter(str(r.get("organization_id")) for r in resumes)
        j_cnt = Counter(str(r.get("organization_id")) for r in jobs)
        a_cnt = Counter(str(r.get("organization_id")) for r in agent_runs)

        needle = (search or "").strip().lower()
        items: list[AdminOrgItem] = []
        for o in orgs:
            oid = str(o["id"])
            st = str(o.get("status") or "active")
            if st not in {"active", "suspended"}:
                st = "active"
            if org_status and st != org_status:
                continue
            if needle and not (
                _safe_list_filter_contains(o.get("name"), needle)
                or _safe_list_filter_contains(o.get("slug"), needle)
            ):
                continue
            items.append(
                AdminOrgItem(
                    id=UUID(oid),
                    name=str(o.get("name") or ""),
                    slug=str(o.get("slug") or ""),
                    organization_type=o.get("organization_type"),
                    team_size=o.get("team_size"),
                    status=st,  # type: ignore[arg-type]
                    member_count=m_cnt[oid],
                    candidate_count=c_cnt[oid],
                    resume_count=r_cnt[oid],
                    job_count=j_cnt[oid],
                    agent_run_count=a_cnt[oid],
                    created_at=o.get("created_at"),
                )
            )

        total = len(items)
        offset = (page - 1) * page_size
        return AdminOrgListResponse(
            items=items[offset : offset + page_size],
            total=total,
            page=page,
            page_size=page_size,
        )

    async def get_organization_detail(self, org_id: UUID) -> AdminOrgDetailResponse:
        rows = await self._safe_select(
            TableName.ORGANIZATIONS.value,
            select="*",
            filters={"id": f"eq.{org_id}"},
            limit=1,
        )
        if not rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found")
        o = rows[0]
        members = await self._safe_select(
            TableName.ORGANIZATION_MEMBERS.value,
            select="user_id,role,status,created_at",
            filters={"organization_id": f"eq.{org_id}"},
            limit=200,
        )
        profile_ids = [str(m["user_id"]) for m in members if m.get("user_id")]
        prof_map: dict[str, dict[str, Any]] = {}
        if profile_ids:
            profs = await self._safe_select(
                TableName.PROFILES.value,
                select="id,email,full_name",
                filters={"id": f"in.({','.join(profile_ids)})"},
                limit=len(profile_ids),
            )
            prof_map = {str(p["id"]): p for p in profs}

        # Privacy-safe candidate metadata ONLY: never raw_text, email, phone, or resume storage URLs.
        candidates = await self._safe_select(
            TableName.CANDIDATES.value,
            select="id,full_name,current_title,pipeline_stage,created_at",
            filters={"organization_id": f"eq.{org_id}"},
            order="created_at.desc",
            limit=50,
        )
        jobs = await self._safe_select(
            TableName.JOBS.value,
            select="id,title,status,department,created_at",
            filters={"organization_id": f"eq.{org_id}"},
            order="created_at.desc",
            limit=50,
        )
        cand_count = await self._safe_count(TableName.CANDIDATES.value, filters={"organization_id": f"eq.{org_id}"})
        resume_count = await self._safe_count(TableName.RESUMES.value, filters={"organization_id": f"eq.{org_id}"})
        job_count = await self._safe_count(TableName.JOBS.value, filters={"organization_id": f"eq.{org_id}"})
        run_count = await self._safe_count(TableName.AGENT_RUNS.value, filters={"organization_id": f"eq.{org_id}"})

        st = str(o.get("status") or "active")
        if st not in {"active", "suspended"}:
            st = "active"

        return AdminOrgDetailResponse(
            id=UUID(str(o["id"])),
            name=str(o.get("name") or ""),
            slug=str(o.get("slug") or ""),
            organization_type=o.get("organization_type"),
            team_size=o.get("team_size"),
            status=st,  # type: ignore[arg-type]
            member_count=len(members),
            candidate_count=cand_count,
            resume_count=resume_count,
            job_count=job_count,
            agent_run_count=run_count,
            created_at=o.get("created_at"),
            members=[
                AdminOrgMemberSummary(
                    user_id=UUID(str(m["user_id"])),
                    email=prof_map.get(str(m["user_id"]), {}).get("email"),
                    full_name=prof_map.get(str(m["user_id"]), {}).get("full_name"),
                    role=str(m.get("role") or "viewer"),
                    status=str(m.get("status") or "active"),
                    created_at=m.get("created_at"),
                )
                for m in members
            ],
            candidates=[
                AdminOrgCandidateSummary(
                    id=UUID(str(c["id"])),
                    full_name=str(c.get("full_name") or ""),
                    current_title=c.get("current_title"),
                    pipeline_stage=str(c.get("pipeline_stage") or "new"),
                    created_at=c.get("created_at"),
                )
                for c in candidates
            ],
            jobs=[
                AdminOrgJobSummary(
                    id=UUID(str(j["id"])),
                    title=str(j.get("title") or ""),
                    status=str(j.get("status") or "draft"),
                    department=j.get("department"),
                    created_at=j.get("created_at"),
                )
                for j in jobs
            ],
        )

    async def update_organization_status(
        self,
        admin_user: CurrentUser,
        org_id: UUID,
        payload: AdminOrgStatusUpdateRequest,
    ) -> AdminOrgDetailResponse:
        rows = await self._safe_select(
            TableName.ORGANIZATIONS.value,
            select="id,name",
            filters={"id": f"eq.{org_id}"},
            limit=1,
        )
        if not rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found")
        try:
            await self.supabase.update(
                TableName.ORGANIZATIONS.value,
                filters={"id": f"eq.{org_id}"},
                payload={"status": payload.status},
                returning=True,
                use_service_role=True,
            )
        except SupabaseRequestError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Organization status update requires migration 009_phase11_super_admin.sql",
            ) from exc

        await self._record_platform_audit(
            admin_user=admin_user,
            action="admin.org_status_changed",
            target_type="organization",
            target_id=str(org_id),
            organization_id=org_id,
            details={"new_status": payload.status, "reason": payload.reason},
        )
        return await self.get_organization_detail(org_id)

    # ------------------------------------------------------------------
    # AI Monitoring & Agent Logs
    # ------------------------------------------------------------------

    def _build_agent_run_item(
        self,
        r: dict[str, Any],
        tools_by_run: dict[str, list[AdminToolCallItem]],
    ) -> AdminAgentRunItem:
        token_usage = r.get("token_usage") if isinstance(r.get("token_usage"), dict) else {}
        return AdminAgentRunItem(
            id=UUID(str(r["id"])),
            organization_id=UUID(str(r["organization_id"])),
            user_id=UUID(str(r["user_id"])) if r.get("user_id") else None,
            workflow_name=str(r.get("workflow_name") or ""),
            status=str(r.get("status") or "completed"),
            input_summary=_redact_error_text(r.get("input_summary")),
            output_summary=_redact_error_text(r.get("output_summary")),
            latency_ms=_safe_int(r.get("latency_ms")),
            token_usage=redact_for_logs(token_usage),
            estimated_cost_usd=_safe_float(r.get("estimated_cost_usd")),
            error_message=_redact_error_text(r.get("error_message")),
            tool_calls=tools_by_run.get(str(r["id"]), []),
            created_at=r.get("created_at"),
        )

    async def get_ai_monitoring(self) -> AdminAiMonitoringResponse:
        runs = await self._safe_select(
            TableName.AGENT_RUNS.value,
            select="*",
            order="created_at.desc",
            limit=500,
        )
        tools = await self._safe_select(
            TableName.AGENT_TOOL_LOGS.value,
            select="*",
            order="created_at.desc",
            limit=2000,
        )
        total_runs = await self._safe_count(TableName.AGENT_RUNS.value)
        completed_runs = await self._safe_count(
            TableName.AGENT_RUNS.value,
            filters={"status": "eq.completed"},
        )
        failed_runs = await self._safe_count(
            TableName.AGENT_RUNS.value,
            filters={"status": "eq.failed"},
        )
        lats = [_safe_int(r.get("latency_ms")) for r in runs if _safe_int(r.get("latency_ms")) is not None]
        avg_latency = round(sum(lats) / len(lats), 2) if lats else None

        in_tokens = [
            _safe_int((r.get("token_usage") or {}).get("input_tokens"))
            for r in runs
            if isinstance(r.get("token_usage"), dict)
            and _safe_int((r.get("token_usage") or {}).get("input_tokens")) is not None
        ]
        out_tokens = [
            _safe_int((r.get("token_usage") or {}).get("output_tokens"))
            for r in runs
            if isinstance(r.get("token_usage"), dict)
            and _safe_int((r.get("token_usage") or {}).get("output_tokens")) is not None
        ]
        costs = [
            _safe_float(r.get("estimated_cost_usd"))
            for r in runs
            if _safe_float(r.get("estimated_cost_usd")) is not None
        ]
        telemetry_available = bool(in_tokens or out_tokens or costs)

        tool_total: Counter[str] = Counter()
        tool_failed: Counter[str] = Counter()
        err_buckets: Counter[str] = Counter()
        tools_by_run: dict[str, list[AdminToolCallItem]] = defaultdict(list)

        for t in tools:
            tname = str(t.get("tool_name") or "unknown")
            tstatus = str(t.get("status") or "completed")
            tool_total[tname] += 1
            if tstatus in {"failed", "blocked"}:
                tool_failed[tname] += 1
                err_buckets[f"tool:{tname}:{tstatus}"] += 1
            rid = str(t.get("agent_run_id") or "")
            if rid:
                tools_by_run[rid].append(
                    AdminToolCallItem(
                        id=UUID(str(t["id"])),
                        tool_name=tname,
                        status=tstatus,
                        requires_approval=bool(t.get("requires_approval")),
                        approval_request_id=(
                            UUID(str(t["approval_request_id"])) if t.get("approval_request_id") else None
                        ),
                        duration_ms=_safe_int(t.get("duration_ms")),
                        tool_input=redact_for_logs(t.get("tool_input") if isinstance(t.get("tool_input"), dict) else {}),
                        tool_output=redact_for_logs(t.get("tool_output") if isinstance(t.get("tool_output"), dict) else {}),
                        created_at=t.get("created_at"),
                    )
                )

        for r in runs:
            if r.get("status") == "failed":
                err_buckets[f"workflow:{r.get('workflow_name') or 'unknown'}"] += 1

        return AdminAiMonitoringResponse(
            total_runs=total_runs,
            completed_runs=completed_runs,
            failed_runs=failed_runs,
            avg_latency_ms=avg_latency,
            total_input_tokens=sum(in_tokens) if in_tokens else None,
            total_output_tokens=sum(out_tokens) if out_tokens else None,
            total_estimated_cost_usd=round(sum(costs), 6) if costs else None,
            telemetry_available=telemetry_available,
            top_tools=[
                AdminToolFrequencyItem(tool_name=name, count=cnt, failed_count=tool_failed[name])
                for name, cnt in tool_total.most_common(12)
            ],
            error_breakdown=[
                AdminErrorBucketItem(category=cat, count=cnt)
                for cat, cnt in err_buckets.most_common(12)
            ],
            recent_runs=[self._build_agent_run_item(r, tools_by_run) for r in runs[:15]],
        )

    async def list_agent_logs(
        self,
        *,
        status_filter: str | None = None,
        workflow_name: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> AdminAgentLogListResponse:
        filters: dict[str, str] = {}
        if status_filter:
            filters["status"] = f"eq.{status_filter}"
        if workflow_name:
            filters["workflow_name"] = f"eq.{workflow_name}"

        total = await self._safe_count(TableName.AGENT_RUNS.value, filters=filters or None)
        offset = (page - 1) * page_size
        runs = await self._safe_select(
            TableName.AGENT_RUNS.value,
            select="*",
            filters=filters or None,
            order="created_at.desc",
            limit=page_size,
            offset=offset,
        )
        run_ids = [str(r["id"]) for r in runs if r.get("id")]
        tools_by_run: dict[str, list[AdminToolCallItem]] = defaultdict(list)
        if run_ids:
            tool_rows = await self._safe_select(
                TableName.AGENT_TOOL_LOGS.value,
                select="*",
                filters={"agent_run_id": f"in.({','.join(run_ids)})"},
                order="created_at.asc",
                limit=min(500, max(50, len(run_ids) * 10)),
            )
            for t in tool_rows:
                rid = str(t.get("agent_run_id") or "")
                tools_by_run[rid].append(
                    AdminToolCallItem(
                        id=UUID(str(t["id"])),
                        tool_name=str(t.get("tool_name") or ""),
                        status=str(t.get("status") or "completed"),
                        requires_approval=bool(t.get("requires_approval")),
                        approval_request_id=(
                            UUID(str(t["approval_request_id"])) if t.get("approval_request_id") else None
                        ),
                        duration_ms=_safe_int(t.get("duration_ms")),
                        tool_input=redact_for_logs(t.get("tool_input") if isinstance(t.get("tool_input"), dict) else {}),
                        tool_output=redact_for_logs(t.get("tool_output") if isinstance(t.get("tool_output"), dict) else {}),
                        created_at=t.get("created_at"),
                    )
                )

        items = [self._build_agent_run_item(r, tools_by_run) for r in runs]
        telemetry_available = any(
            it.estimated_cost_usd is not None
            or it.token_usage.get("input_tokens") is not None
            or it.token_usage.get("output_tokens") is not None
            for it in items
        )
        return AdminAgentLogListResponse(
            items=items,
            total=total,
            page=page,
            page_size=page_size,
            telemetry_available=telemetry_available,
        )

    # ------------------------------------------------------------------
    # Audit Logs
    # ------------------------------------------------------------------

    async def list_audit_logs(
        self,
        *,
        scope: str | None = None,
        action: str | None = None,
        outcome: str | None = None,
        search: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> AdminAuditLogListResponse:
        merged: list[AdminAuditLogItem] = []
        if scope in {None, "", "platform"}:
            p_rows = await self._safe_select(PLATFORM_AUDIT_TABLE, select="*", order="created_at.desc", limit=500)
            merged.extend(_normalize_platform_audit(r) for r in p_rows)
        if scope in {None, "", "organization"}:
            o_rows = await self._safe_select(TableName.AUDIT_LOGS.value, select="*", order="created_at.desc", limit=500)
            merged.extend(_normalize_org_audit(r) for r in o_rows)

        needle = (search or "").strip().lower()
        filtered: list[AdminAuditLogItem] = []
        for item in merged:
            if action and action.lower() not in item.action.lower():
                continue
            if outcome and item.outcome != outcome:
                continue
            if needle and not (
                _safe_list_filter_contains(item.action, needle)
                or _safe_list_filter_contains(item.actor_email, needle)
                or _safe_list_filter_contains(item.target_type, needle)
                or _safe_list_filter_contains(item.target_id, needle)
            ):
                continue
            filtered.append(item)

        filtered.sort(key=lambda x: str(x.created_at or ""), reverse=True)
        total = len(filtered)
        offset = (page - 1) * page_size
        return AdminAuditLogListResponse(
            items=filtered[offset : offset + page_size],
            total=total,
            page=page,
            page_size=page_size,
        )

    # ------------------------------------------------------------------
    # Platform Settings (Non-secret only)
    # ------------------------------------------------------------------

    async def get_settings(self) -> AdminPlatformSettingsResponse:
        rows = await self._safe_select(
            PLATFORM_SETTINGS_TABLE,
            select="*",
            filters={"id": "eq.default"},
            limit=1,
        )
        integrations = self._compute_integrations_status()
        if not rows:
            return AdminPlatformSettingsResponse(
                feature_flags=dict(_DEFAULT_FEATURE_FLAGS),
                integrations=integrations,
            )
        row = rows[0]
        raw_flags = row.get("feature_flags") if isinstance(row.get("feature_flags"), dict) else {}
        merged_flags = {**_DEFAULT_FEATURE_FLAGS, **{str(k): bool(v) for k, v in raw_flags.items()}}
        return AdminPlatformSettingsResponse(
            platform_name=str(row.get("platform_name") or "HirePilot AI"),
            branding_subtitle=str(row.get("branding_subtitle") or "Talent Operations"),
            maintenance_mode=bool(row.get("maintenance_mode")),
            feature_flags=merged_flags,
            integrations=integrations,
            updated_by=UUID(str(row["updated_by"])) if row.get("updated_by") else None,
            updated_at=row.get("updated_at"),
        )

    async def update_settings(
        self,
        admin_user: CurrentUser,
        payload: AdminPlatformSettingsUpdateRequest,
    ) -> AdminPlatformSettingsResponse:
        updates = payload.model_dump(exclude_unset=True)
        if not updates:
            return await self.get_settings()

        current = await self.get_settings()
        merged_flags = dict(current.feature_flags)
        if "feature_flags" in updates and isinstance(updates["feature_flags"], dict):
            for k, v in updates["feature_flags"].items():
                merged_flags[str(k)] = bool(v)

        row_payload: dict[str, Any] = {
            "platform_name": updates.get("platform_name", current.platform_name),
            "branding_subtitle": updates.get("branding_subtitle", current.branding_subtitle),
            "maintenance_mode": bool(updates.get("maintenance_mode", current.maintenance_mode)),
            "feature_flags": merged_flags,
            "updated_by": str(admin_user.user_id),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        existing = await self._safe_select(PLATFORM_SETTINGS_TABLE, select="id", filters={"id": "eq.default"}, limit=1)
        try:
            if existing:
                await self.supabase.update(
                    PLATFORM_SETTINGS_TABLE,
                    filters={"id": "eq.default"},
                    payload=row_payload,
                    returning=True,
                    use_service_role=True,
                )
            else:
                await self.supabase.insert(
                    PLATFORM_SETTINGS_TABLE,
                    {"id": "default", **row_payload},
                    returning=True,
                    use_service_role=True,
                )
        except SupabaseRequestError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Platform settings update requires migration 009_phase11_super_admin.sql",
            ) from exc

        await self._record_platform_audit(
            admin_user=admin_user,
            action="admin.settings_updated",
            target_type="platform_settings",
            target_id="default",
            details={"fields": sorted(updates.keys()), "maintenance_mode": row_payload["maintenance_mode"]},
        )
        return await self.get_settings()
