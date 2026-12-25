"""Phase 7 TDD tests: approval expiry, tamper protection, replay prevention, provider failures, conflicts, timezones, and audit trail."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
from typing import Any
from urllib.parse import parse_qs
from uuid import UUID, uuid4

from fastapi.testclient import TestClient
import httpx
import pytest

from app.core.audit import AuditService
from app.core.config import get_settings
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient, get_supabase_client
from app.main import create_app
from app.schemas.approvals import ApprovalDecisionRequest
from app.services.approval_service import ApprovalService
from app.tools.adapters import ProviderError, compute_approval_payload_hash
from tests.conftest import make_test_settings, mint_jwt


class Phase7SupabaseStore:
    """In-memory PostgREST mock supporting approvals, interviews, candidates, jobs, profiles, agent & audit logs."""

    def __init__(self) -> None:
        self.organizations: list[dict[str, Any]] = []
        self.profiles: list[dict[str, Any]] = []
        self.organization_members: list[dict[str, Any]] = []
        self.candidates: list[dict[str, Any]] = []
        self.jobs: list[dict[str, Any]] = []
        self.approval_requests: list[dict[str, Any]] = []
        self.interview_events: list[dict[str, Any]] = []
        self.agent_runs: list[dict[str, Any]] = []
        self.agent_tool_logs: list[dict[str, Any]] = []
        self.audit_logs: list[dict[str, Any]] = []
        self._seq = 0

    def _next_iso(self) -> str:
        self._seq += 1
        base = datetime(2026, 12, 22, 10, 0, 0, tzinfo=timezone.utc) + timedelta(seconds=self._seq)
        return base.isoformat()

    def _table(self, name: str) -> list[dict[str, Any]]:
        return getattr(self, name)

    @staticmethod
    def _matches(row: dict[str, Any], query: dict[str, list[str]]) -> bool:
        for key, values in query.items():
            if key in {"select", "order", "limit", "offset", "on_conflict"}:
                continue
            for expr in values:
                if expr.startswith("eq."):
                    if str(row.get(key)) != expr[3:]:
                        return False
                elif expr.startswith("in.(") and expr.endswith(")"):
                    allowed = set(expr[4:-1].split(","))
                    if str(row.get(key)) not in allowed:
                        return False
                elif expr.startswith("gte."):
                    if str(row.get(key) or "") < expr[4:]:
                        return False
                elif expr.startswith("lte."):
                    if str(row.get(key) or "") > expr[4:]:
                        return False
        return True

    def add_org_user(self, *, org_id: str, user_id: str, role: str, name: str = "User") -> None:
        if not any(o["id"] == org_id for o in self.organizations):
            self.organizations.append({"id": org_id, "name": "Org", "slug": f"org-{org_id[:6]}"})
        self.profiles.append(
            {"id": user_id, "email": f"{role}@example.com", "full_name": name, "onboarding_completed": True}
        )
        self.organization_members.append(
            {
                "id": str(uuid4()),
                "organization_id": org_id,
                "user_id": user_id,
                "role": role,
                "status": "active",
            }
        )

    def handler(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if not path.startswith("/rest/v1/"):
            return httpx.Response(404, json={"message": "Not found"})
        table = path.removeprefix("/rest/v1/")
        if not hasattr(self, table):
            return httpx.Response(404, json={"message": f"Unknown table {table}"})
        rows = self._table(table)
        query = parse_qs(request.url.query.decode())

        if request.method == "GET":
            matched = [dict(r) for r in rows if self._matches(r, query)]
            order = query.get("order", [None])[0]
            if order:
                col, _, direction = order.partition(".")
                matched.sort(key=lambda r: str(r.get(col) or ""), reverse=(direction == "desc"))
            offset = int(query.get("offset", ["0"])[0])
            limit = int(query.get("limit", ["1000"])[0])
            sliced = matched[offset : offset + limit]
            headers = {"content-range": f"0-{max(len(sliced)-1,0)}/{len(matched)}"}
            return httpx.Response(200, json=sliced, headers=headers)

        if request.method == "POST":
            body = json.loads(request.content.decode() or "{}")
            items = body if isinstance(body, list) else [body]
            inserted: list[dict[str, Any]] = []
            for item in items:
                row = dict(item)
                row.setdefault("id", str(uuid4()))
                now = self._next_iso()
                row.setdefault("created_at", now)
                row.setdefault("updated_at", now)
                rows.append(row)
                inserted.append(dict(row))
            return httpx.Response(201, json=inserted)

        if request.method == "PATCH":
            payload = json.loads(request.content.decode() or "{}")
            updated: list[dict[str, Any]] = []
            for row in rows:
                if self._matches(row, query):
                    row.update(payload)
                    row["updated_at"] = self._next_iso()
                    updated.append(dict(row))
            return httpx.Response(200, json=updated)

        if request.method == "DELETE":
            kept, deleted = [], []
            for row in rows:
                if self._matches(row, query):
                    deleted.append(dict(row))
                else:
                    kept.append(row)
            rows[:] = kept
            return httpx.Response(200, json=deleted)

        return httpx.Response(405, json={"message": "Method not allowed"})


def _seed(store: Phase7SupabaseStore) -> dict[str, str]:
    org_a = str(uuid4())
    org_b = str(uuid4())
    recruiter = str(uuid4())
    viewer = str(uuid4())
    admin_b = str(uuid4())
    cand_1 = str(uuid4())
    cand_2 = str(uuid4())
    job_1 = str(uuid4())

    store.add_org_user(org_id=org_a, user_id=recruiter, role="recruiter", name="Rita Recruiter")
    store.add_org_user(org_id=org_a, user_id=viewer, role="viewer", name="Vic Viewer")
    store.add_org_user(org_id=org_b, user_id=admin_b, role="admin", name="Bob OtherOrg")
    store.candidates.extend(
        [
            {"id": cand_1, "organization_id": org_a, "full_name": "Alice Chen", "email": "alice@example.com"},
            {"id": cand_2, "organization_id": org_a, "full_name": "Marcus Rivera", "email": "marcus@example.com"},
        ]
    )
    store.jobs.append({"id": job_1, "organization_id": org_a, "title": "Staff Backend Engineer"})
    return {
        "org_a": org_a,
        "org_b": org_b,
        "recruiter": recruiter,
        "viewer": viewer,
        "admin_b": admin_b,
        "cand_1": cand_1,
        "cand_2": cand_2,
        "job_1": job_1,
    }


def _client(store: Phase7SupabaseStore) -> tuple[TestClient, SupabaseClient]:
    settings = make_test_settings()
    app = create_app()
    supabase = SupabaseClient(
        settings=settings,
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(store.handler)),
    )
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_supabase_client] = lambda: supabase
    return TestClient(app), supabase


def _headers(user_id: str, org_id: str, role: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {mint_jwt(sub=user_id, email=f'{role}@example.com')}",
        "X-Organization-Id": org_id,
    }


# ---------------------------------------------------------------------------
# Approvals: execution, audit history, reject reason, expiry, replay, tamper, RBAC, failure
# ---------------------------------------------------------------------------


def test_approval_lifecycle_execution_audit_history_and_replay_blocked() -> None:
    store = Phase7SupabaseStore()
    ids = _seed(store)
    client, _ = _client(store)
    rec_h = _headers(ids["recruiter"], ids["org_a"], "recruiter")
    other_h = _headers(ids["admin_b"], ids["org_b"], "admin")
    viewer_h = _headers(ids["viewer"], ids["org_a"], "viewer")

    start = (datetime.now(timezone.utc) + timedelta(days=1)).replace(microsecond=0).isoformat()
    end = (datetime.now(timezone.utc) + timedelta(days=1, minutes=45)).replace(microsecond=0).isoformat()

    created = client.post(
        "/api/v1/approvals",
        headers=rec_h,
        json={
            "action_type": "create_interview",
            "target_entity_type": "candidate",
            "target_entity_id": ids["cand_1"],
            "job_id": ids["job_1"],
            "rationale": "Strong technical screen",
            "expires_in_hours": 12,
            "payload": {
                "candidate_id": ids["cand_1"],
                "job_id": ids["job_1"],
                "scheduled_start": start,
                "scheduled_end": end,
                "interview_type": "technical",
            },
        },
    )
    assert created.status_code == 201
    approval = created.json()
    aid = approval["id"]
    assert approval["payload_hash"]
    assert approval["expires_at"]
    assert approval["job_title"] == "Staff Backend Engineer"
    assert approval["requester_name"] == "Rita Recruiter"
    assert approval["recipient"] == "alice@example.com"
    assert approval["is_mock_provider"] is True

    # Cross-org gets 404
    assert client.get(f"/api/v1/approvals/{aid}", headers=other_h).status_code == 404
    assert (
        client.post(f"/api/v1/approvals/{aid}/decision", headers=other_h, json={"decision": "approved"}).status_code
        == 404
    )

    # Viewer gets 403
    assert (
        client.post(f"/api/v1/approvals/{aid}/decision", headers=viewer_h, json={"decision": "approved"}).status_code
        == 403
    )

    # Approve executes through mock-aware tool adapter
    decided = client.post(
        f"/api/v1/approvals/{aid}/decision",
        headers=rec_h,
        json={
            "decision": "approved",
            "review_notes": "Confirmed slot",
            "expected_payload_hash": approval["payload_hash"],
            "expected_action_type": "create_interview",
        },
    )
    assert decided.status_code == 200
    body = decided.json()
    assert body["status"] == "executed"
    assert body["executed_at"] is not None
    assert body["reviewer_name"] == "Rita Recruiter"
    assert body["execution_result"]["is_mock"] is True
    assert len(store.interview_events) == 1

    # Replay / double approval blocked with 409
    replay = client.post(
        f"/api/v1/approvals/{aid}/decision",
        headers=rec_h,
        json={"decision": "approved"},
    )
    assert replay.status_code == 409

    # Detail endpoint includes chronological audit history
    detail = client.get(f"/api/v1/approvals/{aid}", headers=rec_h)
    assert detail.status_code == 200
    actions = [entry["action"] for entry in detail.json()["audit_history"]]
    assert "approval.created" in actions
    assert "approval.approved" in actions
    assert "approval.executed" in actions


def test_approval_rejection_requires_reason() -> None:
    store = Phase7SupabaseStore()
    ids = _seed(store)
    client, _ = _client(store)
    rec_h = _headers(ids["recruiter"], ids["org_a"], "recruiter")

    created = client.post(
        "/api/v1/approvals",
        headers=rec_h,
        json={
            "action_type": "update_candidate_stage",
            "target_entity_type": "candidate",
            "target_entity_id": ids["cand_1"],
            "payload": {"pipeline_stage": "offer"},
        },
    )
    aid = created.json()["id"]

    # Missing reason -> 422
    bad = client.post(f"/api/v1/approvals/{aid}/decision", headers=rec_h, json={"decision": "rejected"})
    assert bad.status_code == 422

    # With rejection_reason -> 200
    good = client.post(
        f"/api/v1/approvals/{aid}/decision",
        headers=rec_h,
        json={"decision": "rejected", "rejection_reason": "Needs final panel debrief first"},
    )
    assert good.status_code == 200
    assert good.json()["status"] == "rejected"
    assert good.json()["review_notes"] == "Needs final panel debrief first"


def test_approval_expiry_and_payload_tamper_blocked() -> None:
    store = Phase7SupabaseStore()
    ids = _seed(store)
    client, _ = _client(store)
    rec_h = _headers(ids["recruiter"], ids["org_a"], "recruiter")

    # 1. Expired approval -> 409 and status transitions to expired
    expired_id = str(uuid4())
    past = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
    payload = {"pipeline_stage": "matched"}
    store.approval_requests.append(
        {
            "id": expired_id,
            "organization_id": ids["org_a"],
            "action_type": "update_candidate_stage",
            "target_entity_type": "candidate",
            "target_entity_id": ids["cand_1"],
            "payload": payload,
            "payload_hash": compute_approval_payload_hash(
                action_type="update_candidate_stage",
                target_entity_type="candidate",
                target_entity_id=ids["cand_1"],
                payload=payload,
            ),
            "expires_at": past,
            "status": "pending",
            "requested_by": ids["recruiter"],
        }
    )
    exp_resp = client.post(
        f"/api/v1/approvals/{expired_id}/decision",
        headers=rec_h,
        json={"decision": "approved"},
    )
    assert exp_resp.status_code == 409
    assert next(r for r in store.approval_requests if r["id"] == expired_id)["status"] == "expired"
    assert any(a["action"] == "approval.expired" for a in store.audit_logs)

    # 2. Tampered payload -> 409 and tamper audit recorded
    tampered_id = str(uuid4())
    orig_payload = {"pipeline_stage": "matched"}
    orig_hash = compute_approval_payload_hash(
        action_type="update_candidate_stage",
        target_entity_type="candidate",
        target_entity_id=ids["cand_1"],
        payload=orig_payload,
    )
    store.approval_requests.append(
        {
            "id": tampered_id,
            "organization_id": ids["org_a"],
            "action_type": "update_candidate_stage",
            "target_entity_type": "candidate",
            "target_entity_id": ids["cand_1"],
            "payload": {"pipeline_stage": "hired"},  # tampered after creation!
            "payload_hash": orig_hash,
            "expires_at": (datetime.now(timezone.utc) + timedelta(hours=12)).isoformat(),
            "status": "pending",
            "requested_by": ids["recruiter"],
        }
    )
    tamper_resp = client.post(
        f"/api/v1/approvals/{tampered_id}/decision",
        headers=rec_h,
        json={"decision": "approved"},
    )
    assert tamper_resp.status_code == 409
    assert any(a["action"] == "approval.tamper_detected" for a in store.audit_logs)


@pytest.mark.asyncio
async def test_approval_provider_failure_persists_failed_status_and_sanitized_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    store = Phase7SupabaseStore()
    ids = _seed(store)
    _, supabase = _client(store)
    audit = AuditService(supabase)
    service = ApprovalService(supabase=supabase, audit=audit)
    recruiter = CurrentUser(
        user_id=UUID(ids["recruiter"]),
        organization_id=UUID(ids["org_a"]),
        role="recruiter",
    )

    aid = str(uuid4())
    payload = {
        "candidate_id": ids["cand_1"],
        "subject": "Interview invite",
        "body": "Let's meet",
        "purpose": "interview_invite",
    }
    store.approval_requests.append(
        {
            "id": aid,
            "organization_id": ids["org_a"],
            "action_type": "send_email",
            "target_entity_type": "candidate",
            "target_entity_id": ids["cand_1"],
            "payload": payload,
            "payload_hash": compute_approval_payload_hash(
                action_type="send_email",
                target_entity_type="candidate",
                target_entity_id=ids["cand_1"],
                payload=payload,
            ),
            "expires_at": (datetime.now(timezone.utc) + timedelta(hours=6)).isoformat(),
            "status": "pending",
            "requested_by": ids["recruiter"],
        }
    )

    async def _boom(**kwargs: Any) -> Any:
        raise ProviderError(
            "SMTP service unavailable",
            provider="resend_email",
            code="smtp_unavailable",
            status_code=503,
            retryable=True,
        )

    monkeypatch.setattr("app.tools.recruitment_tools.execute_approved_agent_tool", _boom)

    item = await service.decide_approval(
        recruiter,
        UUID(aid),
        ApprovalDecisionRequest(decision="approved"),
    )
    assert item.status == "failed"
    assert item.execution_error and "resend_email" in item.execution_error
    assert item.executed_at is not None
    assert any(a["action"] == "approval.execution_failed" for a in store.audit_logs)


# ---------------------------------------------------------------------------
# Interviews: conflict detection, timezones, demo honesty
# ---------------------------------------------------------------------------


def test_interviews_conflict_detection_timezone_and_demo_badge() -> None:
    store = Phase7SupabaseStore()
    ids = _seed(store)
    client, _ = _client(store)
    rec_h = _headers(ids["recruiter"], ids["org_a"], "recruiter")

    # Invalid timezone rejected with 422
    bad_tz = client.post(
        "/api/v1/interviews",
        headers=rec_h,
        json={
            "candidate_id": ids["cand_1"],
            "scheduled_start": "2026-12-25T10:00:00+05:30",
            "scheduled_end": "2026-12-25T11:00:00+05:30",
            "timezone": "Mars/Olympus_Mons",
        },
    )
    assert bad_tz.status_code == 422

    # Valid interview in Asia/Kolkata -> stored in UTC + demo badge
    first = client.post(
        "/api/v1/interviews",
        headers=rec_h,
        json={
            "candidate_id": ids["cand_1"],
            "job_id": ids["job_1"],
            "scheduled_start": "2026-12-25T15:30:00+05:30",  # 10:00 UTC
            "scheduled_end": "2026-12-25T16:30:00+05:30",    # 11:00 UTC
            "timezone": "Asia/Kolkata",
            "interviewer_name": "Priya Lead",
            "interviewer_email": "priya@company.example",
            "interview_type": "technical",
            "meeting_link": "https://meet.example.com/room-1",
        },
    )
    assert first.status_code == 201
    ev1 = first.json()
    assert ev1["timezone"] == "Asia/Kolkata"
    assert ev1["interviewer_name"] == "Priya Lead"
    assert ev1["is_demo_event"] is True
    assert ev1["calendar_provider"] == "demo_calendar"

    # Conflict check endpoint flags overlap (10:30 UTC - 11:30 UTC)
    chk = client.post(
        "/api/v1/interviews/conflicts",
        headers=rec_h,
        json={
            "scheduled_start": "2026-12-25T10:30:00+00:00",
            "scheduled_end": "2026-12-25T11:30:00+00:00",
        },
    )
    assert chk.status_code == 200
    assert chk.json()["has_conflicts"] is True
    assert len(chk.json()["conflicts"]) == 1

    # Scoped interviewer_email check matches Priya and excludes unrelated interviewer
    chk_priya = client.post(
        "/api/v1/interviews/conflicts",
        headers=rec_h,
        json={
            "scheduled_start": "2026-12-25T10:30:00+00:00",
            "scheduled_end": "2026-12-25T11:30:00+00:00",
            "interviewer_email": "PRIYA@company.example",
        },
    )
    assert chk_priya.status_code == 200
    assert chk_priya.json()["has_conflicts"] is True
    assert chk_priya.json()["conflicts"][0]["interviewer_email"] == "priya@company.example"

    chk_other = client.post(
        "/api/v1/interviews/conflicts",
        headers=rec_h,
        json={
            "scheduled_start": "2026-12-25T10:30:00+00:00",
            "scheduled_end": "2026-12-25T11:30:00+00:00",
            "interviewer_email": "someoneelse@company.example",
        },
    )
    assert chk_other.status_code == 200
    assert chk_other.json()["has_conflicts"] is False

    # Overlapping create blocked with 409
    overlap = client.post(
        "/api/v1/interviews",
        headers=rec_h,
        json={
            "candidate_id": ids["cand_2"],
            "scheduled_start": "2026-12-25T10:30:00+00:00",
            "scheduled_end": "2026-12-25T11:30:00+00:00",
            "timezone": "UTC",
        },
    )
    assert overlap.status_code == 409

    # Adjacent slot (11:00 UTC - 11:45 UTC) succeeds
    adjacent = client.post(
        "/api/v1/interviews",
        headers=rec_h,
        json={
            "candidate_id": ids["cand_2"],
            "scheduled_start": "2026-12-25T11:00:00+00:00",
            "scheduled_end": "2026-12-25T11:45:00+00:00",
            "timezone": "UTC",
        },
    )
    assert adjacent.status_code == 201
    ev2_id = adjacent.json()["id"]

    # Rescheduling ev2 to overlap ev1 blocked with 409
    bad_resched = client.patch(
        f"/api/v1/interviews/{ev2_id}",
        headers=rec_h,
        json={
            "scheduled_start": "2026-12-25T10:15:00+00:00",
            "scheduled_end": "2026-12-25T11:00:00+00:00",
            "status": "rescheduled",
        },
    )
    assert bad_resched.status_code == 409

    # Updating ev1's own notes/timezone does NOT self-conflict
    self_ok = client.patch(
        f"/api/v1/interviews/{ev1['id']}",
        headers=rec_h,
        json={"notes": "Updated notes", "scheduled_start": "2026-12-25T10:00:00+00:00", "scheduled_end": "2026-12-25T11:00:00+00:00"},
    )
    assert self_ok.status_code == 200
