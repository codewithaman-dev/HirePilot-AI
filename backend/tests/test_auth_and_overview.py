"""Integration tests for auth onboarding RPC, /auth/me, /dashboard/overview, and /audit-logs."""

from __future__ import annotations

import json
import re
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import parse_qs
from uuid import uuid4

import httpx

from tests.conftest import (
    TEST_SERVICE_ROLE_KEY,
    build_test_client,
    make_test_settings,
    mint_jwt,
)


class FakeSupabaseStore:
    """In-memory mock of Supabase PostgREST & RPC endpoints for deterministic route testing."""

    def __init__(self) -> None:
        self.organizations: list[dict[str, Any]] = []
        self.profiles: list[dict[str, Any]] = []
        self.organization_members: list[dict[str, Any]] = []
        self.candidates: list[dict[str, Any]] = []
        self.resumes: list[dict[str, Any]] = []
        self.jobs: list[dict[str, Any]] = []
        self.candidate_job_matches: list[dict[str, Any]] = []
        self.approval_requests: list[dict[str, Any]] = []
        self.interview_events: list[dict[str, Any]] = []
        self.agent_runs: list[dict[str, Any]] = []
        self.audit_logs: list[dict[str, Any]] = []
        self.seen_requests: list[tuple[str, str, dict[str, list[str]], str]] = []

    def _table(self, name: str) -> list[dict[str, Any]]:
        return getattr(self, name)

    @staticmethod
    def _matches_filters(row: dict[str, Any], query: dict[str, list[str]]) -> bool:
        for key, values in query.items():
            if key in {"select", "order", "limit", "offset", "on_conflict"}:
                continue
            for expr in values:
                if expr.startswith("eq."):
                    expected = expr[3:]
                    if str(row.get(key)) != expected:
                        return False
                elif expr.startswith("gte."):
                    threshold = expr[4:]
                    actual = row.get(key)
                    if actual is None or str(actual) < threshold:
                        return False
                elif expr.startswith("in.(") and expr.endswith(")"):
                    allowed = set(expr[4:-1].split(","))
                    if str(row.get(key)) not in allowed:
                        return False
        return True

    def _handle_bootstrap_rpc(self, params: dict[str, Any]) -> dict[str, Any]:
        user_id = str(params["p_user_id"])
        email = str(params.get("p_email") or "")
        full_name = params.get("p_full_name")
        org_name = str(params["p_organization_name"])
        raw_slug = params.get("p_slug")
        now_iso = datetime.now(timezone.utc).isoformat()

        existing_member = next(
            (
                m
                for m in self.organization_members
                if str(m.get("user_id")) == user_id and m.get("status") == "active"
            ),
            None,
        )
        if existing_member is not None:
            org = next(
                o for o in self.organizations if str(o["id"]) == str(existing_member["organization_id"])
            )
            return {
                "organization": org,
                "role": existing_member["role"],
                "already_existed": True,
            }

        base_slug = re.sub(r"[^a-z0-9]+", "-", (raw_slug or org_name).lower()).strip("-")[:60] or "organization"
        org_id = str(uuid4())
        org = {"id": org_id, "name": org_name, "slug": base_slug, "created_at": now_iso}
        self.organizations.append(org)

        existing_profile = next((p for p in self.profiles if str(p["id"]) == user_id), None)
        if existing_profile is not None:
            existing_profile.update(
                {"email": email, "full_name": full_name, "default_organization_id": org_id}
            )
        else:
            self.profiles.append(
                {
                    "id": user_id,
                    "email": email,
                    "full_name": full_name,
                    "default_organization_id": org_id,
                    "created_at": now_iso,
                }
            )

        self.organization_members.append(
            {
                "id": str(uuid4()),
                "organization_id": org_id,
                "user_id": user_id,
                "role": "admin",
                "status": "active",
                "created_at": now_iso,
            }
        )
        self.audit_logs.append(
            {
                "id": str(uuid4()),
                "organization_id": org_id,
                "actor_id": user_id,
                "actor_type": "user",
                "action": "organization.bootstrapped",
                "entity_type": "organization",
                "entity_id": org_id,
                "details": {"organization_name": org_name, "slug": base_slug, "role": "admin"},
                "created_at": now_iso,
            }
        )
        return {"organization": org, "role": "admin", "already_existed": False}

    def handle(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        query = parse_qs(request.url.query.decode("utf-8"))
        auth_header = request.headers.get("Authorization", "")
        self.seen_requests.append((request.method, path, query, auth_header))

        if path == "/rest/v1/rpc/bootstrap_organization_for_user" and request.method == "POST":
            params = json.loads(request.content.decode("utf-8"))
            return httpx.Response(200, json=self._handle_bootstrap_rpc(params))

        if not path.startswith("/rest/v1/"):
            return httpx.Response(404, json={"message": "Not found"})

        table_name = path.removeprefix("/rest/v1/")
        rows = self._table(table_name)

        if request.method == "GET":
            matched = [row for row in rows if self._matches_filters(row, query)]
            total = len(matched)

            order = query.get("order", [None])[0]
            if order:
                col, _, direction = order.partition(".")
                matched.sort(key=lambda r: str(r.get(col) or ""), reverse=(direction == "desc"))

            offset = int(query.get("offset", ["0"])[0])
            limit_vals = query.get("limit")
            if limit_vals:
                limit = int(limit_vals[0])
                sliced = matched[offset : offset + limit]
            else:
                sliced = matched[offset:]

            headers: dict[str, str] = {}
            if "count=exact" in request.headers.get("Prefer", ""):
                headers["Content-Range"] = f"0-0/{total}"
                return httpx.Response(200, json=sliced[:1], headers=headers)
            return httpx.Response(200, json=sliced, headers=headers)

        return httpx.Response(405, json={"message": "Method not allowed"})


def test_bootstrap_organization_uses_atomic_rpc_and_validates_slug() -> None:
    store = FakeSupabaseStore()
    settings = make_test_settings()
    client = build_test_client(settings, transport_handler=store.handle)

    user_id = str(uuid4())
    token = mint_jwt(sub=user_id, email="founder@acme.ai", full_name="Dana Founder")
    headers = {"Authorization": f"Bearer {token}"}

    # Invalid slug rejected with 422
    bad_slug_resp = client.post(
        "/api/v1/auth/bootstrap-organization",
        json={"organization_name": "Acme Recruiting", "slug": "Bad Slug!"},
        headers=headers,
    )
    assert bad_slug_resp.status_code == 422

    # First call invokes atomic RPC and creates org, profile, active admin member, and audit log
    resp1 = client.post(
        "/api/v1/auth/bootstrap-organization",
        json={"organization_name": "Acme Recruiting"},
        headers=headers,
    )
    assert resp1.status_code == 200
    data1 = resp1.json()
    assert data1["already_existed"] is False
    assert data1["role"] == "admin"
    assert data1["user_id"] == user_id
    assert data1["organization"]["name"] == "Acme Recruiting"
    assert data1["organization"]["slug"] == "acme-recruiting"
    assert len(store.organizations) == 1
    assert len(store.profiles) == 1
    assert len(store.organization_members) == 1
    assert len(store.audit_logs) == 1
    assert any(
        path == "/rest/v1/rpc/bootstrap_organization_for_user"
        and auth == f"Bearer {TEST_SERVICE_ROLE_KEY}"
        for _, path, _, auth in store.seen_requests
    )

    # Second call returns existing organization idempotently
    resp2 = client.post(
        "/api/v1/auth/bootstrap-organization",
        json={"organization_name": "Acme Recruiting"},
        headers=headers,
    )
    assert resp2.status_code == 200
    data2 = resp2.json()
    assert data2["already_existed"] is True
    assert data2["organization"]["id"] == data1["organization"]["id"]
    assert len(store.organizations) == 1
    assert len(store.audit_logs) == 1

    # /auth/me succeeds and passes user's JWT for defense-in-depth RLS read
    me_resp = client.get("/api/v1/auth/me", headers=headers)
    assert me_resp.status_code == 200
    me = me_resp.json()
    assert me["user_id"] == user_id
    assert me["role"] == "admin"
    assert me["organization_id"] == data1["organization"]["id"]
    assert me["organization"]["slug"] == "acme-recruiting"
    assert any(
        path == "/rest/v1/organizations" and auth == f"Bearer {token}"
        for _, path, _, auth in store.seen_requests
    )


def test_auth_me_returns_403_when_not_onboarded() -> None:
    store = FakeSupabaseStore()
    settings = make_test_settings()
    client = build_test_client(settings, transport_handler=store.handle)

    token = mint_jwt(sub=str(uuid4()), email="new@example.com")
    resp = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 403


def test_x_organization_id_header_enforces_active_membership() -> None:
    store = FakeSupabaseStore()
    settings = make_test_settings()
    client = build_test_client(settings, transport_handler=store.handle)

    org_a = str(uuid4())
    org_b = str(uuid4())
    org_c = str(uuid4())
    user_id = str(uuid4())
    now = datetime.now(timezone.utc).isoformat()

    store.organizations.extend([
        {"id": org_a, "name": "Org A", "slug": "org-a", "created_at": now},
        {"id": org_b, "name": "Org B", "slug": "org-b", "created_at": now},
        {"id": org_c, "name": "Org C", "slug": "org-c", "created_at": now},
    ])
    store.profiles.append(
        {"id": user_id, "email": "u@example.com", "full_name": "User", "default_organization_id": org_a}
    )
    store.organization_members.extend([
        {"id": str(uuid4()), "organization_id": org_a, "user_id": user_id, "role": "admin", "status": "active", "created_at": now},
        {"id": str(uuid4()), "organization_id": org_b, "user_id": user_id, "role": "recruiter", "status": "active", "created_at": now},
    ])

    token = mint_jwt(sub=user_id, email="u@example.com")

    resp_b = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}", "X-Organization-Id": org_b},
    )
    assert resp_b.status_code == 200
    assert resp_b.json()["organization_id"] == org_b
    assert resp_b.json()["role"] == "recruiter"

    resp_c = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}", "X-Organization-Id": org_c},
    )
    assert resp_c.status_code == 403

    resp_bad = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}", "X-Organization-Id": "not-a-uuid"},
    )
    assert resp_bad.status_code == 400


def test_dashboard_overview_and_audit_logs_are_scoped_and_use_user_token() -> None:
    store = FakeSupabaseStore()
    settings = make_test_settings()
    client = build_test_client(settings, transport_handler=store.handle)

    org_a = str(uuid4())
    org_b = str(uuid4())
    user_a = str(uuid4())
    now_dt = datetime.now(timezone.utc)
    now = now_dt.isoformat()
    future_interview = (now_dt + timedelta(days=2)).isoformat()
    past_interview = (now_dt - timedelta(days=2)).isoformat()

    store.organizations.extend([
        {"id": org_a, "name": "Org A", "slug": "org-a", "created_at": now},
        {"id": org_b, "name": "Org B", "slug": "org-b", "created_at": now},
    ])
    store.profiles.append(
        {"id": user_a, "email": "a@example.com", "full_name": "Alice", "default_organization_id": org_a}
    )
    store.organization_members.append(
        {"id": str(uuid4()), "organization_id": org_a, "user_id": user_a, "role": "admin", "status": "active", "created_at": now}
    )

    store.candidates.extend([
        {"id": str(uuid4()), "organization_id": org_a, "full_name": "Cand A1", "created_at": now},
        {"id": str(uuid4()), "organization_id": org_a, "full_name": "Cand A2", "created_at": now},
        {"id": str(uuid4()), "organization_id": org_b, "full_name": "Cand B1", "created_at": now},
    ])
    store.resumes.extend([
        {"id": str(uuid4()), "organization_id": org_a, "file_name": "a.pdf", "created_at": now},
        {"id": str(uuid4()), "organization_id": org_b, "file_name": "b.pdf", "created_at": now},
    ])
    store.jobs.extend([
        {"id": str(uuid4()), "organization_id": org_a, "title": "ML Eng", "status": "open"},
        {"id": str(uuid4()), "organization_id": org_a, "title": "Draft Eng", "status": "draft"},
        {"id": str(uuid4()), "organization_id": org_b, "title": "Other Eng", "status": "open"},
    ])
    store.approval_requests.extend([
        {
            "id": str(uuid4()),
            "organization_id": org_a,
            "action_type": "schedule_interview",
            "target_entity_type": "interview",
            "target_entity_id": str(uuid4()),
            "rationale": "Strong match",
            "status": "pending",
            "created_at": now,
        },
        {
            "id": str(uuid4()),
            "organization_id": org_b,
            "action_type": "schedule_interview",
            "status": "pending",
            "created_at": now,
        },
    ])
    store.interview_events.extend([
        {
            "id": str(uuid4()),
            "organization_id": org_a,
            "candidate_id": str(uuid4()),
            "job_id": str(uuid4()),
            "scheduled_start": future_interview,
            "interview_type": "video",
            "status": "scheduled",
        },
        {
            # Past interview should NOT be counted as upcoming
            "id": str(uuid4()),
            "organization_id": org_a,
            "candidate_id": str(uuid4()),
            "job_id": str(uuid4()),
            "scheduled_start": past_interview,
            "interview_type": "video",
            "status": "scheduled",
        },
        {
            "id": str(uuid4()),
            "organization_id": org_b,
            "scheduled_start": future_interview,
            "status": "scheduled",
        },
    ])
    store.agent_runs.append(
        {
            "id": str(uuid4()),
            "organization_id": org_a,
            "workflow_name": "resume_ingestion",
            "status": "completed",
            "output_summary": "Parsed 1 resume",
            "latency_ms": 420,
            "created_at": now,
        }
    )
    for idx in range(3):
        store.audit_logs.append(
            {
                "id": str(uuid4()),
                "organization_id": org_a,
                "actor_id": user_a,
                "actor_type": "user",
                "action": "candidate.created" if idx < 2 else "job.created",
                "entity_type": "candidate" if idx < 2 else "job",
                "entity_id": str(uuid4()),
                "details": {"seq": idx},
                "created_at": f"2026-12-19T10:0{idx}:00+00:00",
            }
        )
    store.audit_logs.append(
        {
            "id": str(uuid4()),
            "organization_id": org_b,
            "actor_id": str(uuid4()),
            "actor_type": "user",
            "action": "candidate.created",
            "entity_type": "candidate",
            "entity_id": str(uuid4()),
            "details": {},
            "created_at": now,
        }
    )

    token = mint_jwt(sub=user_a, email="a@example.com")
    headers = {"Authorization": f"Bearer {token}"}

    store.seen_requests.clear()
    overview_resp = client.get("/api/v1/dashboard/overview", headers=headers)
    assert overview_resp.status_code == 200
    overview = overview_resp.json()
    assert overview["organization_id"] == org_a
    assert overview["counts"] == {
        "candidates": 2,
        "resumes": 1,
        "candidates_processed": 0,
        "active_jobs": 1,
        "avg_match_score": None,
        "pending_approvals": 1,
        "upcoming_interviews": 1,
    }
    assert len(overview["pending_approvals"]) == 1
    assert len(overview["upcoming_interviews"]) == 1
    assert len(overview["recent_agent_runs"]) == 1
    assert len(overview["recent_audit_logs"]) == 3
    assert all(item["organization_id"] == org_a for item in overview["recent_audit_logs"])

    # Confirm user-scoped queries used the caller's JWT instead of service role key
    overview_data_requests = [
        req for req in store.seen_requests if req[1].startswith("/rest/v1/candidates") or req[1].startswith("/rest/v1/audit_logs")
    ]
    assert overview_data_requests
    assert all(auth == f"Bearer {token}" for _, _, _, auth in overview_data_requests)

    store.seen_requests.clear()
    audit_resp = client.get("/api/v1/audit-logs?page=1&page_size=2", headers=headers)
    assert audit_resp.status_code == 200
    audit_data = audit_resp.json()
    assert audit_data["total"] == 3
    assert audit_data["page"] == 1
    assert audit_data["page_size"] == 2
    assert audit_data["has_more"] is True
    assert len(audit_data["items"]) == 2
    assert all(item["organization_id"] == org_a for item in audit_data["items"])
    assert all(
        auth == f"Bearer {token}"
        for _, path, _, auth in store.seen_requests
        if path == "/rest/v1/audit_logs"
    )

    filtered_resp = client.get("/api/v1/audit-logs?action=job.created", headers=headers)
    assert filtered_resp.status_code == 200
    filtered_data = filtered_resp.json()
    assert filtered_data["total"] == 1
    assert filtered_data["items"][0]["action"] == "job.created"

    # Invalid filter characters rejected by query validation
    bad_filter_resp = client.get("/api/v1/audit-logs?action=bad;drop", headers=headers)
    assert bad_filter_resp.status_code == 422
