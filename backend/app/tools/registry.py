"""Default controlled tool registry backed by Supabase with approval-gate enforcement."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from app.agents.base import contains_protected_attribute_keys
from app.core.supabase import SupabaseClient
from app.models.entities import InterviewStatus, PipelineStage, TableName
from app.services.google_calendar_oauth import resolve_calendar_adapter_for_org
from app.tools.adapters import normalize_to_utc, validate_timezone
from app.tools.base import ControlledToolRegistry, ToolDefinition

_VALID_PIPELINE_STAGES: frozenset[str] = frozenset(stage.value for stage in PipelineStage)


def _assert_fair_payload(payload: dict[str, Any]) -> None:
    forbidden = contains_protected_attribute_keys(payload)
    if forbidden:
        raise ValueError(
            f"Protected attributes are prohibited in action payloads: {', '.join(forbidden)}"
        )


def build_default_tool_registry(*, supabase: SupabaseClient) -> ControlledToolRegistry:
    """Register HirePilot AI approval-gated tools executing against Supabase."""
    registry = ControlledToolRegistry()

    async def schedule_interview_handler(tool_input: dict[str, Any]) -> dict[str, Any]:
        _assert_fair_payload(tool_input)
        tz_key = validate_timezone(tool_input.get("timezone"))
        start = normalize_to_utc(str(tool_input["scheduled_start"]), tz_key)
        end = normalize_to_utc(str(tool_input["scheduled_end"]), tz_key)
        if end <= start:
            raise ValueError("scheduled_end must be after scheduled_start")

        org_uuid = UUID(str(tool_input["organization_id"]))
        calendar = await resolve_calendar_adapter_for_org(supabase, org_uuid)
        cal_event = await calendar.create_event(
            title=str(tool_input.get("title") or "Candidate Interview"),
            start=start,
            end=end,
            attendees=[str(tool_input["recipient"])] if tool_input.get("recipient") else None,
            meeting_link=tool_input.get("meeting_link") or None,
            description=tool_input.get("notes") or None,
            timezone_name=tz_key,
        )
        is_demo = bool(cal_event.get("is_demo_event", cal_event.get("is_mock", True)))
        provider_name = str(cal_event.get("calendar_provider") or ("demo_calendar" if is_demo else calendar.provider))

        row: dict[str, Any] = {
            "organization_id": str(tool_input["organization_id"]),
            "candidate_id": str(tool_input["candidate_id"]),
            "job_id": str(tool_input["job_id"]) if tool_input.get("job_id") else None,
            "approval_request_id": (
                str(tool_input["approval_request_id"])
                if tool_input.get("approval_request_id")
                else None
            ),
            "scheduled_start": start.isoformat(),
            "scheduled_end": end.isoformat(),
            "timezone": tz_key,
            "interview_type": str(tool_input.get("interview_type") or "video"),
            "meeting_link": tool_input.get("meeting_link") or None,
            "interviewer_name": tool_input.get("interviewer_name") or None,
            "interviewer_email": tool_input.get("interviewer_email") or None,
            "calendar_provider": provider_name,
            "external_event_id": cal_event.get("external_event_id"),
            "external_event_url": cal_event.get("external_event_url"),
            "is_demo_event": is_demo,
            "status": InterviewStatus.SCHEDULED.value,
            "notes": tool_input.get("notes") or None,
            "created_by": str(tool_input["actor_id"]) if tool_input.get("actor_id") else None,
        }
        inserted = await supabase.insert(
            TableName.INTERVIEW_EVENTS.value,
            row,
            returning=True,
            use_service_role=True,
        )
        return {
            "interview_event": inserted[0] if inserted else row,
            "calendar_event": cal_event,
            "is_mock": is_demo,
            "is_demo_event": is_demo,
            "provider": provider_name,
        }

    async def update_candidate_stage_handler(tool_input: dict[str, Any]) -> dict[str, Any]:
        _assert_fair_payload(tool_input)
        stage = str(tool_input.get("pipeline_stage") or "").strip().lower()
        if stage not in _VALID_PIPELINE_STAGES:
            raise ValueError(f"Unsupported pipeline_stage: {stage}")

        updated = await supabase.update(
            TableName.CANDIDATES.value,
            {
                "id": f"eq.{tool_input['candidate_id']}",
                "organization_id": f"eq.{tool_input['organization_id']}",
            },
            {"pipeline_stage": stage},
            returning=True,
            use_service_role=True,
        )
        if not updated:
            raise ValueError("Candidate not found in organization")
        return {"candidate_id": str(tool_input["candidate_id"]), "pipeline_stage": stage}

    async def draft_outreach_handler(tool_input: dict[str, Any]) -> dict[str, Any]:
        # shortcut: stores approved outreach draft without external SMTP delivery; wire provider when configured.
        _assert_fair_payload(tool_input)
        return {
            "delivered": False,
            "mode": "draft_saved",
            "subject": str(tool_input.get("subject") or ""),
            "body": str(tool_input.get("body") or ""),
        }

    registry.register(
        ToolDefinition(
            name="schedule_interview",
            description="Create a scheduled interview event linked to an approved request.",
            requires_approval=True,
            allowed_roles=("owner", "admin", "recruiter", "hiring_manager"),
        ),
        schedule_interview_handler,
    )
    registry.register(
        ToolDefinition(
            name="update_candidate_stage",
            description="Move a candidate to a new pipeline stage after human approval.",
            requires_approval=True,
            allowed_roles=("owner", "admin", "recruiter", "hiring_manager"),
        ),
        update_candidate_stage_handler,
    )
    registry.register(
        ToolDefinition(
            name="draft_outreach",
            description="Approve a candidate outreach message draft for recruiter sending.",
            requires_approval=True,
            allowed_roles=("owner", "admin", "recruiter", "hiring_manager"),
        ),
        draft_outreach_handler,
    )
    return registry
