"""Calendar and Email provider interfaces, timezone/conflict helpers, and honest demo adapters."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
import re
from typing import Any, Literal, Protocol
from urllib.parse import quote
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx

_EMAIL_RE = re.compile(r"^([^@\s])([^@\s]*)(@[^@\s]+)$")
_GOOGLE_CALENDAR_BASE = "https://www.googleapis.com/calendar/v3"
_RESEND_EMAILS_URL = "https://api.resend.com/emails"


class ProviderError(RuntimeError):
    """Sanitized external Calendar/Email provider failure."""

    def __init__(
        self,
        message: str,
        *,
        provider: str,
        code: str = "provider_error",
        status_code: int | None = None,
        retryable: bool = False,
    ) -> None:
        super().__init__(message)
        self.provider = provider
        self.code = code
        self.status_code = status_code
        self.retryable = retryable


def _get_tzinfo(tz_name: str) -> timezone | ZoneInfo:
    if tz_name in {"UTC", "Etc/UTC", "Z"}:
        return timezone.utc
    try:
        return ZoneInfo(tz_name)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise ValueError(f"Invalid timezone: {tz_name}") from exc


def validate_timezone(tz_name: str | None) -> str:
    """Validate and normalize an IANA timezone name, defaulting blank values to UTC."""
    if tz_name is None:
        return "UTC"
    cleaned = str(tz_name).strip()
    if not cleaned:
        return "UTC"
    if cleaned in {"UTC", "Etc/UTC", "Z"}:
        return "UTC"
    _get_tzinfo(cleaned)
    return cleaned


def normalize_to_utc(dt: datetime | str, tz_name: str | None = None) -> datetime:
    """Parse a datetime/ISO string and normalize it to timezone-aware UTC."""
    tz_key = validate_timezone(tz_name)
    if isinstance(dt, str):
        parsed = datetime.fromisoformat(dt.strip().replace("Z", "+00:00"))
    else:
        parsed = dt
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=_get_tzinfo(tz_key))
    return parsed.astimezone(timezone.utc)


def format_in_timezone(dt: datetime | str, tz_name: str = "UTC") -> str:
    """Format a datetime/ISO string in the requested validated IANA timezone."""
    tz_key = validate_timezone(tz_name)
    return normalize_to_utc(dt).astimezone(_get_tzinfo(tz_key)).isoformat()


def detect_conflicts(
    start: datetime | str,
    end: datetime | str,
    existing_events: list[dict[str, Any]],
    *,
    exclude_event_id: UUID | str | None = None,
    tz_name: str | None = None,
) -> list[dict[str, Any]]:
    """Return non-cancelled interview events overlapping [start, end)."""
    target_start = normalize_to_utc(start, tz_name)
    target_end = normalize_to_utc(end, tz_name)
    if target_end <= target_start:
        raise ValueError("scheduled_end must be after scheduled_start")

    excluded = str(exclude_event_id) if exclude_event_id is not None else None
    conflicts: list[dict[str, Any]] = []
    for event in existing_events:
        if str(event.get("status") or "scheduled").lower() == "cancelled":
            continue
        event_id = str(event.get("id") or "")
        if excluded and event_id == excluded:
            continue
        try:
            ev_start = normalize_to_utc(event["scheduled_start"])
            ev_end = normalize_to_utc(event["scheduled_end"])
        except Exception:
            continue
        if ev_start < target_end and ev_end > target_start:
            conflicts.append(
                {
                    "id": event_id,
                    "candidate_id": str(event["candidate_id"]) if event.get("candidate_id") else None,
                    "job_id": str(event["job_id"]) if event.get("job_id") else None,
                    "scheduled_start": ev_start.isoformat(),
                    "scheduled_end": ev_end.isoformat(),
                    "interview_type": str(event.get("interview_type") or "video"),
                    "status": str(event.get("status") or "scheduled"),
                    "interviewer_email": event.get("interviewer_email"),
                }
            )
    return conflicts


def compute_approval_payload_hash(
    *,
    action_type: str,
    target_entity_type: str,
    target_entity_id: UUID | str | None,
    payload: dict[str, Any],
) -> str:
    """Compute canonical SHA-256 hash of an approval request's action and payload."""
    canonical = {
        "action_type": str(action_type),
        "target_entity_type": str(target_entity_type),
        "target_entity_id": str(target_entity_id) if target_entity_id is not None else None,
        "payload": payload,
    }
    encoded = json.dumps(canonical, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _redact_email(email: str | None) -> str | None:
    if not email:
        return None
    cleaned = email.strip()
    match = _EMAIL_RE.match(cleaned)
    if not match:
        return "***"
    return f"{match.group(1)}***{match.group(3)}"


def _compute_free_slots(
    *,
    window_start: datetime,
    window_end: datetime,
    duration_minutes: int,
    busy_windows: list[tuple[datetime, datetime]] | None,
    max_slots: int = 5,
) -> tuple[int, list[dict[str, str]]]:
    duration = timedelta(minutes=max(15, min(int(duration_minutes), 240)))
    normalized_busy = sorted(
        (max(window_start, normalize_to_utc(s)), min(window_end, normalize_to_utc(e)))
        for s, e in (busy_windows or [])
        if normalize_to_utc(e) > window_start and normalize_to_utc(s) < window_end
    )

    merged: list[tuple[datetime, datetime]] = []
    for start, end in normalized_busy:
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))

    slots: list[dict[str, str]] = []
    cursor = window_start
    for busy_start, busy_end in merged:
        while cursor + duration <= busy_start and len(slots) < max_slots:
            slot_end = cursor + duration
            slots.append({"start": cursor.isoformat(), "end": slot_end.isoformat()})
            cursor = slot_end + timedelta(minutes=15)
        cursor = max(cursor, busy_end)
        if len(slots) >= max_slots:
            break

    while cursor + duration <= window_end and len(slots) < max_slots:
        slot_end = cursor + duration
        slots.append({"start": cursor.isoformat(), "end": slot_end.isoformat()})
        cursor = slot_end + timedelta(minutes=15)
    return len(merged), slots


class CalendarProvider(Protocol):
    """Protocol implemented by demo and external calendar adapters."""

    is_mock: bool
    provider: str
    provider_mode: Literal["mock", "configured"]

    async def check_availability(
        self,
        *,
        start_after: datetime,
        end_before: datetime,
        duration_minutes: int = 45,
        busy_windows: list[tuple[datetime, datetime]] | None = None,
        max_slots: int = 5,
    ) -> dict[str, Any]: ...

    def detect_conflicts(
        self,
        *,
        start: datetime | str,
        end: datetime | str,
        existing_events: list[dict[str, Any]],
        exclude_event_id: UUID | str | None = None,
    ) -> list[dict[str, Any]]: ...

    async def create_event(
        self,
        *,
        title: str,
        start: datetime,
        end: datetime,
        attendees: list[str] | None = None,
        meeting_link: str | None = None,
        description: str | None = None,
        timezone_name: str = "UTC",
    ) -> dict[str, Any]: ...


class EmailProvider(Protocol):
    """Protocol implemented by demo and external email adapters."""

    is_mock: bool
    provider: str
    provider_mode: Literal["mock", "configured"]

    async def send_email(
        self,
        *,
        to_email: str | None,
        subject: str,
        body: str,
        purpose: str = "outreach",
    ) -> dict[str, Any]: ...

    async def send_interview_email(
        self,
        *,
        to_email: str | None,
        subject: str,
        body: str,
    ) -> dict[str, Any]: ...


class CalendarAdapter:
    """Honest demo/mock calendar adapter used when no external calendar provider is configured."""

    def __init__(self, *, provider_name: str | None = None) -> None:
        del provider_name
        self.is_mock: bool = True
        self.provider: str = "mock_calendar"
        self.provider_mode: Literal["mock", "configured"] = "mock"

    def detect_conflicts(
        self,
        *,
        start: datetime | str,
        end: datetime | str,
        existing_events: list[dict[str, Any]],
        exclude_event_id: UUID | str | None = None,
    ) -> list[dict[str, Any]]:
        return detect_conflicts(start, end, existing_events, exclude_event_id=exclude_event_id)

    async def check_availability(
        self,
        *,
        start_after: datetime,
        end_before: datetime,
        duration_minutes: int = 45,
        busy_windows: list[tuple[datetime, datetime]] | None = None,
        max_slots: int = 5,
    ) -> dict[str, Any]:
        window_start = normalize_to_utc(start_after)
        window_end = normalize_to_utc(end_before)
        if window_end <= window_start:
            raise ValueError("end_before must be after start_after")
        busy_count, slots = _compute_free_slots(
            window_start=window_start,
            window_end=window_end,
            duration_minutes=duration_minutes,
            busy_windows=busy_windows,
            max_slots=max_slots,
        )
        return {
            "is_mock": True,
            "is_demo_event": True,
            "provider": self.provider,
            "calendar_provider": "demo_calendar",
            "provider_mode": "mock",
            "external_synced": False,
            "window_start": window_start.isoformat(),
            "window_end": window_end.isoformat(),
            "duration_minutes": int(duration_minutes),
            "busy_count": busy_count,
            "suggested_slots": slots,
            "message": (
                "Mock calendar adapter active — availability was computed from local "
                "interview records only; no external calendar was queried."
            ),
        }

    async def create_event(
        self,
        *,
        title: str,
        start: datetime,
        end: datetime,
        attendees: list[str] | None = None,
        meeting_link: str | None = None,
        description: str | None = None,
        timezone_name: str = "UTC",
    ) -> dict[str, Any]:
        del description
        tz_key = validate_timezone(timezone_name)
        start_utc = normalize_to_utc(start, tz_key)
        end_utc = normalize_to_utc(end, tz_key)
        if end_utc <= start_utc:
            raise ValueError("scheduled_end must be after scheduled_start")
        return {
            "event_id": f"mock-cal-{uuid4().hex[:12]}",
            "status": "simulated",
            "title": title[:200],
            "start": start_utc.isoformat(),
            "end": end_utc.isoformat(),
            "timezone": tz_key,
            "meeting_link": meeting_link,
            "attendee_count": len(attendees or []),
            "is_mock": True,
            "is_demo_event": True,
            "provider": self.provider,
            "calendar_provider": "demo_calendar",
            "provider_mode": "mock",
            "external_event_created": False,
            "external_event_id": None,
            "external_event_url": None,
            "invite_sent": False,
            "message": (
                "Mock calendar mode — no external calendar event or invite was created. "
                "The interview record was saved locally in HirePilot."
            ),
        }


class GoogleCalendarAdapter:
    """Google Calendar REST API v3 adapter used only when explicitly configured."""

    def __init__(
        self,
        *,
        access_token: str,
        calendar_id: str,
        timeout_seconds: float = 10.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        cleaned_token = access_token.strip()
        cleaned_cal_id = calendar_id.strip()
        if not cleaned_token or not cleaned_cal_id:
            raise ProviderError(
                "Google Calendar access token and calendar ID are required",
                provider="google_calendar",
                code="calendar_unconfigured",
                retryable=False,
            )
        self._access_token = cleaned_token
        self._calendar_id = cleaned_cal_id
        self._timeout = timeout_seconds
        self._transport = transport
        self.is_mock: bool = False
        self.provider: str = "google_calendar"
        self.provider_mode: Literal["mock", "configured"] = "configured"

    def detect_conflicts(
        self,
        *,
        start: datetime | str,
        end: datetime | str,
        existing_events: list[dict[str, Any]],
        exclude_event_id: UUID | str | None = None,
    ) -> list[dict[str, Any]]:
        return detect_conflicts(start, end, existing_events, exclude_event_id=exclude_event_id)

    async def _post_json(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        url = f"{_GOOGLE_CALENDAR_BASE}{path}"
        headers = {
            "Authorization": f"Bearer {self._access_token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        try:
            async with httpx.AsyncClient(timeout=self._timeout, transport=self._transport) as client:
                response = await client.post(url, headers=headers, json=payload)
        except (httpx.TimeoutException, httpx.NetworkError, httpx.ConnectError) as exc:
            raise ProviderError(
                f"Google Calendar request failed ({type(exc).__name__})",
                provider=self.provider,
                code="calendar_network_error",
                retryable=True,
            ) from exc

        if response.status_code >= 400:
            raise ProviderError(
                f"Google Calendar returned HTTP {response.status_code}",
                provider=self.provider,
                code="calendar_http_error",
                status_code=response.status_code,
                retryable=response.status_code == 429 or response.status_code >= 500,
            )
        try:
            data = response.json()
            return data if isinstance(data, dict) else {}
        except ValueError as exc:
            raise ProviderError(
                "Google Calendar returned invalid JSON",
                provider=self.provider,
                code="calendar_invalid_response",
                retryable=False,
            ) from exc

    async def check_availability(
        self,
        *,
        start_after: datetime,
        end_before: datetime,
        duration_minutes: int = 45,
        busy_windows: list[tuple[datetime, datetime]] | None = None,
        max_slots: int = 5,
    ) -> dict[str, Any]:
        window_start = normalize_to_utc(start_after)
        window_end = normalize_to_utc(end_before)
        if window_end <= window_start:
            raise ValueError("end_before must be after start_after")
        data = await self._post_json(
            "/freeBusy",
            {
                "timeMin": window_start.isoformat(),
                "timeMax": window_end.isoformat(),
                "items": [{"id": self._calendar_id}],
            },
        )
        remote_busy = data.get("calendars", {}).get(self._calendar_id, {}).get("busy", [])
        combined: list[tuple[datetime, datetime]] = list(busy_windows or [])
        for block in remote_busy:
            if isinstance(block, dict) and block.get("start") and block.get("end"):
                combined.append((normalize_to_utc(block["start"]), normalize_to_utc(block["end"])))
        busy_count, slots = _compute_free_slots(
            window_start=window_start,
            window_end=window_end,
            duration_minutes=duration_minutes,
            busy_windows=combined,
            max_slots=max_slots,
        )
        return {
            "is_mock": False,
            "is_demo_event": False,
            "provider": self.provider,
            "calendar_provider": self.provider,
            "provider_mode": "configured",
            "external_synced": True,
            "window_start": window_start.isoformat(),
            "window_end": window_end.isoformat(),
            "duration_minutes": int(duration_minutes),
            "busy_count": busy_count,
            "suggested_slots": slots,
            "message": "Availability synced with Google Calendar.",
        }

    async def create_event(
        self,
        *,
        title: str,
        start: datetime,
        end: datetime,
        attendees: list[str] | None = None,
        meeting_link: str | None = None,
        description: str | None = None,
        timezone_name: str = "UTC",
    ) -> dict[str, Any]:
        tz_key = validate_timezone(timezone_name)
        start_utc = normalize_to_utc(start, tz_key)
        end_utc = normalize_to_utc(end, tz_key)
        if end_utc <= start_utc:
            raise ValueError("scheduled_end must be after scheduled_start")
        body: dict[str, Any] = {
            "summary": title[:200],
            "start": {"dateTime": start_utc.isoformat(), "timeZone": tz_key},
            "end": {"dateTime": end_utc.isoformat(), "timeZone": tz_key},
        }
        if description:
            body["description"] = description[:2000]
        if meeting_link:
            body["location"] = meeting_link
        if attendees:
            body["attendees"] = [{"email": addr} for addr in attendees if addr and "@" in addr]

        encoded_cal = quote(self._calendar_id, safe="")
        data = await self._post_json(f"/calendars/{encoded_cal}/events", body)
        external_id = str(data.get("id") or "") or None
        external_url = str(data.get("htmlLink") or "") or None
        return {
            "event_id": external_id,
            "external_event_id": external_id,
            "external_event_url": external_url,
            "status": str(data.get("status") or "confirmed"),
            "title": title[:200],
            "start": start_utc.isoformat(),
            "end": end_utc.isoformat(),
            "timezone": tz_key,
            "meeting_link": meeting_link,
            "attendee_count": len(attendees or []),
            "is_mock": False,
            "is_demo_event": False,
            "provider": self.provider,
            "calendar_provider": self.provider,
            "provider_mode": "configured",
            "external_event_created": bool(external_id),
            "invite_sent": bool(external_id and attendees),
            "message": "Google Calendar event created.",
        }


class EmailAdapter:
    """Honest demo/mock email adapter used when no external email provider is configured."""

    def __init__(self, *, provider_name: str | None = None) -> None:
        del provider_name
        self.is_mock: bool = True
        self.provider: str = "mock_email"
        self.provider_mode: Literal["mock", "configured"] = "mock"

    async def send_email(
        self,
        *,
        to_email: str | None,
        subject: str,
        body: str,
        purpose: str = "outreach",
    ) -> dict[str, Any]:
        return {
            "message_id": f"mock-email-{uuid4().hex[:12]}",
            "status": "mock_queued",
            "purpose": purpose,
            "recipient_redacted": _redact_email(to_email),
            "subject_preview": subject.strip()[:120],
            "body_length": len(body),
            "is_mock": True,
            "provider": self.provider,
            "provider_mode": "mock",
            "delivered": False,
            "message": "Mock email provider active — no external email was sent or delivered.",
        }

    async def send_interview_email(
        self,
        *,
        to_email: str | None,
        subject: str,
        body: str,
    ) -> dict[str, Any]:
        return await self.send_email(
            to_email=to_email,
            subject=subject,
            body=body,
            purpose="interview_invite",
        )


class ConfiguredEmailAdapter:
    """Resend HTTP API email adapter used only when explicitly configured."""

    def __init__(
        self,
        *,
        api_key: str,
        from_email: str,
        timeout_seconds: float = 10.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        cleaned_key = api_key.strip()
        cleaned_from = from_email.strip()
        if not cleaned_key or not cleaned_from:
            raise ProviderError(
                "RESEND_API_KEY and EMAIL_FROM are required",
                provider="resend",
                code="email_unconfigured",
                retryable=False,
            )
        self._api_key = cleaned_key
        self._from_email = cleaned_from
        self._timeout = timeout_seconds
        self._transport = transport
        self.is_mock: bool = False
        self.provider: str = "resend"
        self.provider_mode: Literal["mock", "configured"] = "configured"

    async def send_email(
        self,
        *,
        to_email: str | None,
        subject: str,
        body: str,
        purpose: str = "outreach",
    ) -> dict[str, Any]:
        if not to_email or not to_email.strip() or "@" not in to_email:
            raise ProviderError(
                "Candidate email address is missing or invalid",
                provider=self.provider,
                code="missing_recipient",
                retryable=False,
            )
        headers = {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        payload = {
            "from": self._from_email,
            "to": [to_email.strip()],
            "subject": subject.strip()[:200],
            "text": body,
        }
        try:
            async with httpx.AsyncClient(timeout=self._timeout, transport=self._transport) as client:
                response = await client.post(_RESEND_EMAILS_URL, headers=headers, json=payload)
        except (httpx.TimeoutException, httpx.NetworkError, httpx.ConnectError) as exc:
            raise ProviderError(
                f"Email provider request failed ({type(exc).__name__})",
                provider=self.provider,
                code="email_network_error",
                retryable=True,
            ) from exc

        if response.status_code >= 400:
            raise ProviderError(
                f"Email provider returned HTTP {response.status_code}",
                provider=self.provider,
                code="email_http_error",
                status_code=response.status_code,
                retryable=response.status_code == 429 or response.status_code >= 500,
            )
        try:
            data = response.json()
            message_id = str(data.get("id") or "") if isinstance(data, dict) else ""
        except ValueError:
            message_id = ""
        return {
            "message_id": message_id or None,
            "status": "sent",
            "purpose": purpose,
            "recipient_redacted": _redact_email(to_email),
            "subject_preview": subject.strip()[:120],
            "body_length": len(body),
            "is_mock": False,
            "provider": self.provider,
            "provider_mode": "configured",
            "delivered": True,
            "message": "Email accepted for delivery by Resend.",
        }

    async def send_interview_email(
        self,
        *,
        to_email: str | None,
        subject: str,
        body: str,
    ) -> dict[str, Any]:
        return await self.send_email(
            to_email=to_email,
            subject=subject,
            body=body,
            purpose="interview_invite",
        )


_PLACEHOLDER_MARKERS: tuple[str, ...] = (
    "<your_",
    "your-verified-domain",
    "your-resend-api-key",
    "your-google-oauth",
    "your-calendar-id",
    "placeholder",
    "changeme",
)


def _is_placeholder_value(value: str) -> bool:
    cleaned = value.strip()
    if not cleaned:
        return True
    low = cleaned.lower()
    if "<" in cleaned and ">" in cleaned:
        return True
    return any(marker in low for marker in _PLACEHOLDER_MARKERS)


def _read_setting(settings: Any | None, attr: str, env_key: str) -> str:
    env_val = os.environ.get(env_key, "").strip()
    if env_val:
        return "" if _is_placeholder_value(env_val) else env_val
    if settings is not None:
        val = str(getattr(settings, attr, "") or "").strip()
        return "" if _is_placeholder_value(val) else val
    return ""


def get_calendar_adapter(
    *,
    settings: Any | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> CalendarAdapter | GoogleCalendarAdapter:
    """Return GoogleCalendarAdapter when configured via env or Settings(.env), else demo CalendarAdapter."""
    if settings is None:
        try:
            from app.core.config import get_settings

            settings = get_settings()
        except Exception:
            settings = None
    enabled_env = os.environ.get("CALENDAR_PROVIDER_ENABLED", "").strip().lower()
    if enabled_env == "false" or (
        enabled_env == "" and settings is not None and not getattr(settings, "calendar_provider_enabled", True)
    ):
        return CalendarAdapter()
    token = _read_setting(settings, "google_calendar_access_token", "GOOGLE_CALENDAR_ACCESS_TOKEN") or _read_setting(
        settings, "google_calendar_credentials", "GOOGLE_CALENDAR_CREDENTIALS"
    )
    calendar_id = _read_setting(settings, "google_calendar_id", "GOOGLE_CALENDAR_ID")
    if token and calendar_id:
        return GoogleCalendarAdapter(access_token=token, calendar_id=calendar_id, transport=transport)
    return CalendarAdapter()


def get_email_adapter(
    *,
    settings: Any | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> EmailAdapter | ConfiguredEmailAdapter:
    """Return ConfiguredEmailAdapter when configured via env or Settings(.env), else demo EmailAdapter."""
    if settings is None:
        try:
            from app.core.config import get_settings

            settings = get_settings()
        except Exception:
            settings = None
    api_key = _read_setting(settings, "resend_api_key", "RESEND_API_KEY")
    from_email = _read_setting(settings, "email_from", "EMAIL_FROM")
    if api_key and from_email:
        return ConfiguredEmailAdapter(api_key=api_key, from_email=from_email, transport=transport)
    return EmailAdapter()
