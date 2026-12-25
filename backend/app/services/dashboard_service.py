"""Service layer for organization-scoped dashboard overview aggregation."""

from __future__ import annotations

import asyncio
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from app.core.supabase import SupabaseClient
from app.models.entities import ApprovalStatus, JobStatus, ParseStatus, PipelineStage, TableName
from app.schemas.audit import AuditLogItem
from app.schemas.dashboard import (
    ActivitySeriesPoint,
    AgentRunSummary,
    DashboardCounts,
    DashboardCountsResponse,
    DashboardDateRange,
    DashboardOverviewResponse,
    MatchScoreBucket,
    PendingApprovalSummary,
    PipelineStageCount,
    RecentCandidateSummary,
    RecentJobMatchSummary,
    UpcomingInterviewSummary,
)

PIPELINE_STAGES: tuple[str, ...] = tuple(stage.value for stage in PipelineStage)
MATCH_BUCKETS: tuple[str, ...] = ("0-49", "50-69", "70-84", "85-100")
_DATE_RANGE_DAYS: dict[str, int] = {"7d": 7, "30d": 30, "90d": 90}


class DashboardService:
    """Aggregates real organization-scoped KPI counts, analytics, and recent activity feeds."""

    def __init__(self, supabase: SupabaseClient) -> None:
        self.supabase = supabase

    async def get_counts(
        self,
        organization_id: UUID,
        *,
        access_token: str | None = None,
    ) -> DashboardCountsResponse:
        """Return lightweight count-only badge totals scoped to organization_id."""
        org_filter = f"eq.{organization_id}"
        now_iso = datetime.now(timezone.utc).isoformat()
        use_service_role = not bool(access_token)
        token = access_token or None

        (
            pending_approvals_count,
            upcoming_interviews_count,
            active_jobs_count,
            candidates_count,
        ) = await asyncio.gather(
            self.supabase.count(
                TableName.APPROVAL_REQUESTS.value,
                filters={
                    "organization_id": org_filter,
                    "status": f"eq.{ApprovalStatus.PENDING.value}",
                },
                use_service_role=use_service_role,
                access_token=token,
            ),
            self.supabase.count(
                TableName.INTERVIEW_EVENTS.value,
                filters={
                    "organization_id": org_filter,
                    "status": "in.(scheduled,rescheduled)",
                    "scheduled_start": f"gte.{now_iso}",
                },
                use_service_role=use_service_role,
                access_token=token,
            ),
            self.supabase.count(
                TableName.JOBS.value,
                filters={
                    "organization_id": org_filter,
                    "status": f"eq.{JobStatus.OPEN.value}",
                },
                use_service_role=use_service_role,
                access_token=token,
            ),
            self.supabase.count(
                TableName.CANDIDATES.value,
                filters={"organization_id": org_filter},
                use_service_role=use_service_role,
                access_token=token,
            ),
        )

        return DashboardCountsResponse(
            organization_id=organization_id,
            pending_approvals=pending_approvals_count,
            upcoming_interviews=upcoming_interviews_count,
            active_jobs=active_jobs_count,
            candidates=candidates_count,
        )

    async def get_overview(
        self,
        organization_id: UUID,
        *,
        date_range: DashboardDateRange = "30d",
        access_token: str | None = None,
    ) -> DashboardOverviewResponse:
        org_filter = f"eq.{organization_id}"
        now_dt = datetime.now(timezone.utc)
        now_iso = now_dt.isoformat()
        use_service_role = not bool(access_token)
        token = access_token or None

        window_days = _DATE_RANGE_DAYS.get(date_range)
        cutoff_dt: datetime | None = None
        if window_days is not None:
            start_day = now_dt.date() - timedelta(days=window_days - 1)
            cutoff_dt = datetime(
                start_day.year, start_day.month, start_day.day, tzinfo=timezone.utc
            )

        candidate_filters: dict[str, str] = {"organization_id": org_filter}
        resume_filters: dict[str, str] = {"organization_id": org_filter}
        parsed_resume_filters: dict[str, str] = {
            "organization_id": org_filter,
            "parse_status": f"eq.{ParseStatus.PARSED.value}",
        }
        match_filters: dict[str, str] = {"organization_id": org_filter}
        agent_activity_filters: dict[str, str] = {"organization_id": org_filter}

        if cutoff_dt is not None:
            cutoff_expr = f"gte.{cutoff_dt.isoformat()}"
            candidate_filters["created_at"] = cutoff_expr
            resume_filters["created_at"] = cutoff_expr
            parsed_resume_filters["created_at"] = cutoff_expr
            match_filters["created_at"] = cutoff_expr
            agent_activity_filters["created_at"] = cutoff_expr

        (
            candidates_count,
            resumes_count,
            parsed_resume_rows,
            active_jobs_count,
            pending_approvals_count,
            upcoming_interviews_count,
            candidate_rows,
            match_rows,
            agent_activity_rows,
            pending_approvals_rows,
            upcoming_interviews_rows,
            recent_agent_runs_rows,
            recent_audit_logs_rows,
        ) = await asyncio.gather(
            self.supabase.count(
                TableName.CANDIDATES.value,
                filters=candidate_filters,
                use_service_role=use_service_role,
                access_token=token,
            ),
            self.supabase.count(
                TableName.RESUMES.value,
                filters=resume_filters,
                use_service_role=use_service_role,
                access_token=token,
            ),
            self.supabase.select_all(
                TableName.RESUMES.value,
                select="id,candidate_id",
                filters=parsed_resume_filters,
                order="created_at.desc",
                use_service_role=use_service_role,
                access_token=token,
            ),
            self.supabase.count(
                TableName.JOBS.value,
                filters={"organization_id": org_filter, "status": f"eq.{JobStatus.OPEN.value}"},
                use_service_role=use_service_role,
                access_token=token,
            ),
            self.supabase.count(
                TableName.APPROVAL_REQUESTS.value,
                filters={
                    "organization_id": org_filter,
                    "status": f"eq.{ApprovalStatus.PENDING.value}",
                },
                use_service_role=use_service_role,
                access_token=token,
            ),
            self.supabase.count(
                TableName.INTERVIEW_EVENTS.value,
                filters={
                    "organization_id": org_filter,
                    "status": "in.(scheduled,rescheduled)",
                    "scheduled_start": f"gte.{now_iso}",
                },
                use_service_role=use_service_role,
                access_token=token,
            ),
            self.supabase.select_all(
                TableName.CANDIDATES.value,
                select="id,full_name,current_title,location,pipeline_stage,created_at",
                filters=candidate_filters,
                order="created_at.desc",
                use_service_role=use_service_role,
                access_token=token,
            ),
            self.supabase.select_all(
                TableName.CANDIDATE_JOB_MATCHES.value,
                select="id,candidate_id,job_id,overall_score,model_version,created_at",
                filters=match_filters,
                order="created_at.desc",
                use_service_role=use_service_role,
                access_token=token,
            ),
            self.supabase.select_all(
                TableName.AGENT_RUNS.value,
                select="id,created_at",
                filters=agent_activity_filters,
                order="created_at.asc",
                use_service_role=use_service_role,
                access_token=token,
            ),
            self.supabase.select(
                TableName.APPROVAL_REQUESTS.value,
                select="id,action_type,target_entity_type,target_entity_id,rationale,status,created_at",
                filters={
                    "organization_id": org_filter,
                    "status": f"eq.{ApprovalStatus.PENDING.value}",
                },
                order="created_at.desc",
                limit=5,
                use_service_role=use_service_role,
                access_token=token,
            ),
            self.supabase.select(
                TableName.INTERVIEW_EVENTS.value,
                select="id,candidate_id,job_id,scheduled_start,interview_type,status",
                filters={
                    "organization_id": org_filter,
                    "status": "in.(scheduled,rescheduled)",
                    "scheduled_start": f"gte.{now_iso}",
                },
                order="scheduled_start.asc",
                limit=5,
                use_service_role=use_service_role,
                access_token=token,
            ),
            self.supabase.select(
                TableName.AGENT_RUNS.value,
                select="id,workflow_name,status,output_summary,latency_ms,created_at",
                filters={"organization_id": org_filter},
                order="created_at.desc",
                limit=10,
                use_service_role=use_service_role,
                access_token=token,
            ),
            self.supabase.select(
                TableName.AUDIT_LOGS.value,
                select="id,organization_id,actor_id,actor_type,action,entity_type,entity_id,details,created_at",
                filters={"organization_id": org_filter},
                order="created_at.desc",
                limit=10,
                use_service_role=use_service_role,
                access_token=token,
            ),
        )

        candidates_processed_count = self._count_distinct_processed_candidates(parsed_resume_rows)
        pipeline_breakdown = self._compute_pipeline_breakdown(candidate_rows)
        avg_match_score, match_distribution = self._compute_match_metrics(match_rows)
        activity_series = self._compute_activity_series(
            today=now_dt.date(),
            date_range=date_range,
            candidate_rows=candidate_rows,
            match_rows=match_rows,
            agent_run_rows=agent_activity_rows,
        )

        top_matches = match_rows[:5]
        candidate_name_map, job_title_map = await self._fetch_enrichment_maps(
            org_filter=org_filter,
            match_rows=top_matches,
            interview_rows=upcoming_interviews_rows,
            use_service_role=use_service_role,
            access_token=token,
        )

        recent_candidates = [
            RecentCandidateSummary.model_validate(
                {
                    **row,
                    "pipeline_stage": row.get("pipeline_stage") or PipelineStage.NEW.value,
                }
            )
            for row in candidate_rows[:5]
        ]
        recent_job_matches = [
            RecentJobMatchSummary.model_validate(
                {
                    **row,
                    "candidate_name": candidate_name_map.get(str(row.get("candidate_id"))),
                    "job_title": job_title_map.get(str(row.get("job_id"))),
                }
            )
            for row in top_matches
        ]
        upcoming_interviews = [
            UpcomingInterviewSummary.model_validate(
                {
                    **row,
                    "candidate_name": (
                        candidate_name_map.get(str(row["candidate_id"]))
                        if row.get("candidate_id")
                        else None
                    ),
                    "job_title": (
                        job_title_map.get(str(row["job_id"])) if row.get("job_id") else None
                    ),
                }
            )
            for row in upcoming_interviews_rows
        ]

        return DashboardOverviewResponse(
            organization_id=organization_id,
            date_range=date_range,
            counts=DashboardCounts(
                candidates=candidates_count,
                resumes=resumes_count,
                candidates_processed=candidates_processed_count,
                active_jobs=active_jobs_count,
                avg_match_score=avg_match_score,
                pending_approvals=pending_approvals_count,
                upcoming_interviews=upcoming_interviews_count,
            ),
            pipeline_breakdown=pipeline_breakdown,
            match_distribution=match_distribution,
            activity_series=activity_series,
            recent_candidates=recent_candidates,
            recent_job_matches=recent_job_matches,
            pending_approvals=[
                PendingApprovalSummary.model_validate(row) for row in pending_approvals_rows
            ],
            upcoming_interviews=upcoming_interviews,
            recent_agent_runs=[
                AgentRunSummary.model_validate(row) for row in recent_agent_runs_rows
            ],
            recent_audit_logs=[
                AuditLogItem.model_validate(row) for row in recent_audit_logs_rows
            ],
        )

    async def _fetch_enrichment_maps(
        self,
        *,
        org_filter: str,
        match_rows: list[dict[str, Any]],
        interview_rows: list[dict[str, Any]],
        use_service_role: bool,
        access_token: str | None,
    ) -> tuple[dict[str, str], dict[str, str]]:
        candidate_ids = sorted(
            {
                str(row["candidate_id"])
                for row in (*match_rows, *interview_rows)
                if row.get("candidate_id")
            }
        )
        job_ids = sorted(
            {
                str(row["job_id"])
                for row in (*match_rows, *interview_rows)
                if row.get("job_id")
            }
        )

        async def _empty() -> list[dict[str, Any]]:
            return []

        cand_coro = (
            self.supabase.select(
                TableName.CANDIDATES.value,
                select="id,full_name",
                filters={"organization_id": org_filter, "id": f"in.({','.join(candidate_ids)})"},
                use_service_role=use_service_role,
                access_token=access_token,
            )
            if candidate_ids
            else _empty()
        )
        job_coro = (
            self.supabase.select(
                TableName.JOBS.value,
                select="id,title",
                filters={"organization_id": org_filter, "id": f"in.({','.join(job_ids)})"},
                use_service_role=use_service_role,
                access_token=access_token,
            )
            if job_ids
            else _empty()
        )
        cand_rows, job_rows = await asyncio.gather(cand_coro, job_coro)
        cand_map = {
            str(r["id"]): str(r["full_name"])
            for r in cand_rows
            if r.get("id") and r.get("full_name")
        }
        job_map = {
            str(r["id"]): str(r["title"])
            for r in job_rows
            if r.get("id") and r.get("title")
        }
        return cand_map, job_map

    @staticmethod
    def _count_distinct_processed_candidates(parsed_resume_rows: list[dict[str, Any]]) -> int:
        distinct_ids = {
            str(row["candidate_id"])
            for row in parsed_resume_rows
            if row.get("candidate_id")
        }
        unlinked_count = sum(1 for row in parsed_resume_rows if not row.get("candidate_id"))
        return len(distinct_ids) + unlinked_count

    @staticmethod
    def _compute_pipeline_breakdown(
        candidate_rows: list[dict[str, Any]],
    ) -> list[PipelineStageCount]:
        counts: Counter[str] = Counter()
        for row in candidate_rows:
            stage = str(row.get("pipeline_stage") or PipelineStage.NEW.value)
            if stage in PIPELINE_STAGES:
                counts[stage] += 1
            else:
                counts[PipelineStage.NEW.value] += 1
        return [PipelineStageCount(stage=stage, count=counts[stage]) for stage in PIPELINE_STAGES]

    @staticmethod
    def _compute_match_metrics(
        match_rows: list[dict[str, Any]],
    ) -> tuple[float | None, list[MatchScoreBucket]]:
        bucket_counts: Counter[str] = Counter()
        scores: list[float] = []
        for row in match_rows:
            raw_score = row.get("overall_score")
            if raw_score is None:
                continue
            score = float(raw_score)
            scores.append(score)
            if score < 50:
                bucket_counts["0-49"] += 1
            elif score < 70:
                bucket_counts["50-69"] += 1
            elif score < 85:
                bucket_counts["70-84"] += 1
            else:
                bucket_counts["85-100"] += 1

        avg_score = round(sum(scores) / len(scores), 2) if scores else None
        distribution = [
            MatchScoreBucket(bucket=bucket, count=bucket_counts[bucket])
            for bucket in MATCH_BUCKETS
        ]
        return avg_score, distribution

    @classmethod
    def _compute_activity_series(
        cls,
        *,
        today: date,
        date_range: DashboardDateRange,
        candidate_rows: list[dict[str, Any]],
        match_rows: list[dict[str, Any]],
        agent_run_rows: list[dict[str, Any]],
    ) -> list[ActivitySeriesPoint]:
        candidate_dates = [
            d for row in candidate_rows if (d := cls._parse_iso_date(row.get("created_at"))) is not None
        ]
        match_dates = [
            d for row in match_rows if (d := cls._parse_iso_date(row.get("created_at"))) is not None
        ]
        agent_dates = [
            d for row in agent_run_rows if (d := cls._parse_iso_date(row.get("created_at"))) is not None
        ]

        window_days = _DATE_RANGE_DAYS.get(date_range)
        if window_days is not None:
            start_date = today - timedelta(days=window_days - 1)
        else:
            all_dates = candidate_dates + match_dates + agent_dates
            if all_dates:
                earliest = min(all_dates)
                start_date = min(earliest, today)
            else:
                start_date = today - timedelta(days=29)

        cand_counts = Counter(d for d in candidate_dates if start_date <= d <= today)
        match_counts = Counter(d for d in match_dates if start_date <= d <= today)
        agent_counts = Counter(d for d in agent_dates if start_date <= d <= today)

        total_days = (today - start_date).days + 1
        return [
            ActivitySeriesPoint(
                date=(day := start_date + timedelta(days=offset)).isoformat(),
                candidates=cand_counts[day],
                matches=match_counts[day],
                agent_runs=agent_counts[day],
            )
            for offset in range(total_days)
        ]

    @staticmethod
    def _parse_iso_date(value: Any) -> date | None:
        if value is None:
            return None
        if isinstance(value, datetime):
            if value.tzinfo is not None:
                return value.astimezone(timezone.utc).date()
            return value.date()
        if isinstance(value, date):
            return value
        if isinstance(value, str):
            text = value.strip()
            if not text:
                return None
            if text.endswith("Z"):
                text = text[:-1] + "+00:00"
            try:
                dt = datetime.fromisoformat(text)
                if dt.tzinfo is not None:
                    return dt.astimezone(timezone.utc).date()
                return dt.date()
            except ValueError:
                try:
                    return date.fromisoformat(text[:10])
                except ValueError:
                    return None
        return None
