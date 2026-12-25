"""TDD unit tests for Phase 7 calendar/email adapters, timezones, conflicts, and payload hashing."""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import json
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest

from app.core.security import CurrentUser
from app.models.entities import TableName
from app.tools.adapters import (
    CalendarAdapter,
    ConfiguredEmailAdapter,
    EmailAdapter,
    GoogleCalendarAdapter,
    ProviderError,
    compute_approval_payload_hash,
    detect_conflicts,
    format_in_timezone,
    get_calendar_adapter,
    get_email_adapter,
    normalize_to_utc,
    validate_timezone,
)
from app.tools.recruitment_tools import build_recruitment_tool_registry, invoke_recruitment_tool

ORG_A = UUID("11111111-1111-1111-1111-111111111111")
USER_REC = UUID("33333333-3333-3333-3333-333333333333")
CAND_A1 = UUID("aaaa1111-1111-1111-1111-111111111111")
JOB_A1 = UUID("cccc1111-1111-1111-1111-111111111111")


def test_timezone_helpers_and_invalid_tz() -> None:
    assert validate_timezone(None) == "UTC"
    assert validate_timezone("America/New_York") == "America/New_York"
    assert validate_timezone("Asia/Kolkata") == "Asia/Kolkata"

    with pytest.raises(ValueError, match="Invalid timezone"):
        validate_timezone("Mars/Olympus_Mons")

    utc_dt = normalize_to_utc("2026-12-23T10:00:00", "America/New_York")
    assert utc_dt.tzinfo == timezone.utc
    assert utc_dt.hour == 15  # EST is UTC-5 in December

    formatted = format_in_timezone(utc_dt, "Asia/Kolkata")
    assert "+05:30" in formatted
    assert "T20:30:00" in formatted


def test_detect_conflicts_handles_overlap_adjacent_cancelled_and_exclude() -> None:
    ev1_id = str(uuid4())
    ev2_id = str(uuid4())
    events = [
        {
            "id": ev1_id,
            "candidate_id": str(CAND_A1),
            "scheduled_start": "2026-12-23T14:00:00Z",
            "scheduled_end": "2026-12-23T15:00:00Z",
            "interview_type": "video",
            "status": "scheduled",
            "interviewer_email": "lead@hirepilot.ai",
        },
        {
            "id": ev2_id,
            "candidate_id": str(CAND_A1),
            "scheduled_start": "2026-12-23T14:30:00Z",
            "scheduled_end": "2026-12-23T15:30:00Z",
            "interview_type": "technical",
            "status": "cancelled",
        },
    ]

    # Exact adjacent slot after ev1 has no conflict
    assert (
        detect_conflicts(
            datetime(2026, 12, 23, 15, 0, tzinfo=timezone.utc),
            datetime(2026, 12, 23, 16, 0, tzinfo=timezone.utc),
            events,
        )
        == []
    )

    # Partial overlap detects ev1 only (ev2 is cancelled)
    overlaps = detect_conflicts(
        datetime(2026, 12, 23, 14, 30, tzinfo=timezone.utc),
        datetime(2026, 12, 23, 15, 30, tzinfo=timezone.utc),
        events,
    )
    assert [o["id"] for o in overlaps] == [ev1_id]
    assert overlaps[0]["interviewer_email"] == "lead@hirepilot.ai"

    # Excluding ev1 during reschedule yields no conflict
    assert (
        detect_conflicts(
            datetime(2026, 12, 23, 14, 15, tzinfo=timezone.utc),
            datetime(2026, 12, 23, 15, 15, tzinfo=timezone.utc),
            events,
            exclude_event_id=ev1_id,
        )
        == []
    )


def test_payload_hash_determinism_and_tamper_detection() -> None:
    h1 = compute_approval_payload_hash(
        action_type="create_interview",
        target_entity_type="candidate",
        target_entity_id=CAND_A1,
        payload={"b": 2, "a": {"y": 1, "x": 0}},
    )
    h2 = compute_approval_payload_hash(
        action_type="create_interview",
        target_entity_type="candidate",
        target_entity_id=str(CAND_A1),
        payload={"a": {"x": 0, "y": 1}, "b": 2},
    )
    assert h1 == h2
    assert len(h1) == 64

    h_tampered = compute_approval_payload_hash(
        action_type="create_interview",
        target_entity_type="candidate",
        target_entity_id=CAND_A1,
        payload={"a": {"x": 0, "y": 999}, "b": 2},
    )
    assert h_tampered != h1


def test_google_calendar_adapter_mock_transport_and_failure_honesty() -> None:
    secret_token = "ya29.super-secret-token"

    def ok_handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["Authorization"] == f"Bearer {secret_token}"
        if "freeBusy" in str(request.url):
            return httpx.Response(
                200,
                json={
                    "calendars": {
                        "primary": {
                            "busy": [
                                {
                                    "start": "2026-12-23T14:00:00Z",
                                    "end": "2026-12-23T15:00:00Z",
                                }
                            ]
                        }
                    }
                },
            )
        return httpx.Response(
            200,
            json={
                "id": "gcal-evt-123",
                "htmlLink": "https://calendar.google.com/event?eid=123",
                "status": "confirmed",
            },
        )

    adapter = GoogleCalendarAdapter(
        access_token=secret_token,
        calendar_id="primary",
        transport=httpx.MockTransport(ok_handler),
    )
    assert adapter.is_mock is False
    assert adapter.provider == "google_calendar"
    assert adapter.provider_mode == "configured"

    start = datetime(2026, 12, 23, 13, 0, tzinfo=timezone.utc)
    end = datetime(2026, 12, 23, 17, 0, tzinfo=timezone.utc)
    avail = asyncio.run(adapter.check_availability(start_after=start, end_before=end, duration_minutes=45))
    assert avail["is_mock"] is False
    assert avail["external_synced"] is True
    assert avail["busy_count"] == 1

    created = asyncio.run(
        adapter.create_event(
            title="Technical Interview",
            start=datetime(2026, 12, 23, 15, 30, tzinfo=timezone.utc),
            end=datetime(2026, 12, 23, 16, 15, tzinfo=timezone.utc),
            attendees=["alice@example.com"],
        )
    )
    assert created["is_mock"] is False
    assert created["is_demo_event"] is False
    assert created["external_event_created"] is True
    assert created["external_event_id"] == "gcal-evt-123"
    assert created["external_event_url"] == "https://calendar.google.com/event?eid=123"

    # Error case: 401 raises ProviderError without leaking bearer token
    failing = GoogleCalendarAdapter(
        access_token=secret_token,
        calendar_id="primary",
        transport=httpx.MockTransport(lambda _: httpx.Response(401, json={"error": "invalid_grant"})),
    )
    with pytest.raises(ProviderError) as exc_info:
        asyncio.run(
            failing.create_event(
                title="Fail test",
                start=start,
                end=end,
            )
        )
    assert exc_info.value.status_code == 401
    assert exc_info.value.retryable is False
    assert secret_token not in str(exc_info.value)


def test_email_adapters_configured_mock_transport_and_demo_mode(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in ("GOOGLE_CALENDAR_ACCESS_TOKEN", "GOOGLE_CALENDAR_CREDENTIALS", "GOOGLE_CALENDAR_ID", "RESEND_API_KEY", "EMAIL_FROM"):
        monkeypatch.setenv(key, "")

    assert isinstance(get_calendar_adapter(), CalendarAdapter)
    assert isinstance(get_email_adapter(), EmailAdapter)

    demo_cal = CalendarAdapter()
    demo_evt = asyncio.run(
        demo_cal.create_event(
            title="Demo Interview",
            start=datetime(2026, 12, 23, 15, 0, tzinfo=timezone.utc),
            end=datetime(2026, 12, 23, 16, 0, tzinfo=timezone.utc),
        )
    )
    assert demo_evt["is_mock"] is True
    assert demo_evt["is_demo_event"] is True
    assert demo_evt["calendar_provider"] == "demo_calendar"
    assert demo_evt["external_event_created"] is False

    api_key = "re_test_secret_key_999"

    def resend_ok(request: httpx.Request) -> httpx.Response:
        assert request.headers["Authorization"] == f"Bearer {api_key}"
        body = json.loads(request.content.decode("utf-8"))
        assert body["from"] == "recruiting@hirepilot.ai"
        return httpx.Response(200, json={"id": "msg_abc123"})

    email_adapter = ConfiguredEmailAdapter(
        api_key=api_key,
        from_email="recruiting@hirepilot.ai",
        transport=httpx.MockTransport(resend_ok),
    )
    assert email_adapter.is_mock is False
    assert email_adapter.provider == "resend"
    sent = asyncio.run(
        email_adapter.send_interview_email(
            to_email="alice@example.com",
            subject="Interview confirmed",
            body="See you Thursday.",
        )
    )
    assert sent["delivered"] is True
    assert sent["is_mock"] is False
    assert sent["message_id"] == "msg_abc123"
    assert "alice@example.com" not in str(sent)

    # 500 error raises retryable ProviderError without leaking API key
    failing = ConfiguredEmailAdapter(
        api_key=api_key,
        from_email="recruiting@hirepilot.ai",
        transport=httpx.MockTransport(lambda _: httpx.Response(500, text="server error")),
    )
    with pytest.raises(ProviderError) as exc_info:
        asyncio.run(failing.send_email(to_email="alice@example.com", subject="Hi", body="Body"))
    assert exc_info.value.retryable is True
    assert api_key not in str(exc_info.value)

    # Missing recipient raises non-retryable ProviderError
    with pytest.raises(ProviderError) as missing_exc:
        asyncio.run(email_adapter.send_email(to_email=None, subject="Hi", body="Body"))
    assert missing_exc.value.retryable is False

    # Factory rejects placeholder env values (stays honest demo)
    monkeypatch.setenv("GOOGLE_CALENDAR_ACCESS_TOKEN", "<your_google_oauth_access_token>")
    monkeypatch.setenv("GOOGLE_CALENDAR_ID", "primary")
    monkeypatch.setenv("RESEND_API_KEY", "re_<your_resend_api_key>")
    monkeypatch.setenv("EMAIL_FROM", "hr@your-verified-domain.com")
    assert isinstance(get_calendar_adapter(), CalendarAdapter)
    assert isinstance(get_email_adapter(), EmailAdapter)

    # Factory picks configured adapters when real env vars are present
    monkeypatch.setenv("GOOGLE_CALENDAR_ACCESS_TOKEN", api_key)
    monkeypatch.setenv("GOOGLE_CALENDAR_ID", "team-cal")
    monkeypatch.setenv("RESEND_API_KEY", api_key)
    monkeypatch.setenv("EMAIL_FROM", "hr@hirepilot.ai")
    assert isinstance(get_calendar_adapter(), GoogleCalendarAdapter)
    assert isinstance(get_email_adapter(), ConfiguredEmailAdapter)


def test_recruitment_tools_persist_phase7_approval_columns() -> None:
    class TinySupabase:
        def __init__(self) -> None:
            self.rows: dict[str, list[dict[str, Any]]] = {
                TableName.CANDIDATES.value: [
                    {"id": str(CAND_A1), "organization_id": str(ORG_A), "full_name": "Alice Rivera", "email": "alice@example.com"}
                ],
                TableName.JOBS.value: [
                    {"id": str(JOB_A1), "organization_id": str(ORG_A), "title": "Staff Engineer"}
                ],
                TableName.APPROVAL_REQUESTS.value: [],
                TableName.INTERVIEW_EVENTS.value: [],
            }

        async def select(self, table: str, *, select: str = "*", filters: dict[str, str] | None = None, limit: int | None = None, **_: Any) -> list[dict[str, Any]]:
            out = [r for r in self.rows.get(table, []) if all(str(r.get(k)) == v[3:] for k, v in (filters or {}).items() if v.startswith("eq."))]
            return out[:limit] if limit else out

        async def insert(self, table: str, payload: dict[str, Any], returning: bool = True, **_: Any) -> list[dict[str, Any]]:
            row = {**payload, "id": str(uuid4())}
            self.rows.setdefault(table, []).append(row)
            return [row] if returning else []

    async def _run() -> None:
        sb = TinySupabase()
        user = CurrentUser(user_id=USER_REC, role="recruiter", organization_id=ORG_A)
        registry, meta = build_recruitment_tool_registry(supabase=sb)  # type: ignore[arg-type]

        out = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="create_interview",
            arguments={
                "candidate_id": str(CAND_A1),
                "job_id": str(JOB_A1),
                "scheduled_start": "2026-12-24T15:00:00Z",
                "scheduled_end": "2026-12-24T16:00:00Z",
                "interview_type": "video",
            },
            current_user=user,
            supabase=sb,  # type: ignore[arg-type]
        )
        assert out.activity.status == "awaiting_approval"
        saved = sb.rows[TableName.APPROVAL_REQUESTS.value][0]
        assert saved["job_id"] == str(JOB_A1)
        assert saved["recipient"] == "alice@example.com"
        assert saved["proposed_start"] == "2026-12-24T15:00:00+00:00"
        assert saved["proposed_end"] == "2026-12-24T16:00:00+00:00"
        assert saved["expires_at"] is not None
        assert len(saved["payload_hash"]) == 64

    asyncio.run(_run())
