"""TDD regression tests for Phase 2 security, RBAC, suspended members, and dashboard query accuracy."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import uuid4

import httpx

from app.core.permissions import has_permission
from tests.conftest import build_test_client, make_test_settings, mint_jwt
from tests.test_phase2_auth_settings_dashboard import Phase2SupabaseStore, _seed_org_and_users


def test_hiring_manager_and_validation_edges_on_settings() -> None:
    store = Phase2SupabaseStore()
    seeded = _seed_org_and_users(store)

    client = build_test_client(make_test_settings(), transport_handler=store.handle)
    hm_headers = {"Authorization": f"Bearer {mint_jwt(sub=seeded['users']['hiring_manager'], email='hm@alpha.ai')}"}
    owner_headers = {"Authorization": f"Bearer {mint_jwt(sub=seeded['users']['owner'], email='owner@alpha.ai')}"}

    # Hiring manager can read team, but cannot mutate org settings or team roles
    assert client.get("/api/v1/settings/team", headers=hm_headers).status_code == 200
    assert (
        client.patch("/api/v1/settings/organization", json={"name": "Nope"}, headers=hm_headers).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/settings/team/{seeded['members']['viewer']}",
            json={"role": "recruiter"},
            headers=hm_headers,
        ).status_code
        == 403
    )
    assert (
        client.delete(f"/api/v1/settings/team/{seeded['members']['viewer']}", headers=hm_headers).status_code
        == 403
    )

    # Empty {} payloads return 400; invalid role/status return 422
    assert client.patch("/api/v1/settings/profile", json={}, headers=owner_headers).status_code == 400
    assert client.patch("/api/v1/settings/organization", json={}, headers=owner_headers).status_code == 400
    assert (
        client.patch(
            f"/api/v1/settings/team/{seeded['members']['recruiter']}",
            json={},
            headers=owner_headers,
        ).status_code
        == 400
    )
    assert (
        client.patch(
            f"/api/v1/settings/team/{seeded['members']['recruiter']}",
            json={"role": "superadmin"},
            headers=owner_headers,
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/v1/settings/team/{seeded['members']['recruiter']}",
            json={"status": "deleted"},
            headers=owner_headers,
        ).status_code
        == 422
    )


def test_suspended_member_gets_explicit_suspended_403_not_onboarding() -> None:
    store = Phase2SupabaseStore()
    seeded = _seed_org_and_users(store)
    client = build_test_client(make_test_settings(), transport_handler=store.handle)

    owner_headers = {"Authorization": f"Bearer {mint_jwt(sub=seeded['users']['owner'], email='owner@alpha.ai')}"}
    recruiter_headers = {
        "Authorization": f"Bearer {mint_jwt(sub=seeded['users']['recruiter'], email='recruiter@alpha.ai')}"
    }

    suspend_resp = client.patch(
        f"/api/v1/settings/team/{seeded['members']['recruiter']}",
        json={"status": "suspended"},
        headers=owner_headers,
    )
    assert suspend_resp.status_code == 200
    assert suspend_resp.json()["status"] == "suspended"

    me_resp = client.get("/api/v1/auth/me", headers=recruiter_headers)
    assert me_resp.status_code == 403
    assert "suspended" in me_resp.json()["detail"].lower()


def test_bootstrap_already_existed_does_not_echo_unsaved_role_in_organization() -> None:
    store = Phase2SupabaseStore()
    user_id = str(uuid4())
    org_id = str(uuid4())
    now = datetime.now(timezone.utc).isoformat()
    store.organizations.append({"id": org_id, "name": "Existing Org", "slug": "existing-org", "created_at": now})
    store.profiles.append({"id": user_id, "email": "u@acme.com", "full_name": "U", "role_in_organization": None})
    store.organization_members.append(
        {"id": str(uuid4()), "organization_id": org_id, "user_id": user_id, "role": "admin", "status": "active", "created_at": now}
    )

    client = build_test_client(make_test_settings(), transport_handler=store.handle)
    headers = {"Authorization": f"Bearer {mint_jwt(sub=user_id, email='u@acme.com')}"}
    resp = client.post(
        "/api/v1/auth/bootstrap-organization",
        json={
            "organization_name": "New Attempt",
            "role_in_organization": "Head of Talent",
        },
        headers=headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["already_existed"] is True
    assert body["role_in_organization"] is None


def test_dashboard_metrics_respect_date_range_distinct_processed_and_name_enrichment() -> None:
    store = Phase2SupabaseStore()
    seeded = _seed_org_and_users(store)
    org_a = seeded["org_a"]
    now = datetime.now(timezone.utc)
    recent_iso = (now - timedelta(days=2)).isoformat()
    old_iso = (now - timedelta(days=45)).isoformat()

    cand_recent = str(uuid4())
    cand_old = str(uuid4())
    job_id = str(uuid4())

    store.candidates.extend(
        [
            {
                "id": cand_recent,
                "organization_id": org_a,
                "full_name": "Priya Nair",
                "current_title": "ML Engineer",
                "location": "Austin, TX",
                "pipeline_stage": "matched",
                "created_at": recent_iso,
            },
            {
                "id": cand_old,
                "organization_id": org_a,
                "full_name": "Old Candidate",
                "current_title": "Backend Eng",
                "location": "NYC",
                "pipeline_stage": "hired",
                "created_at": old_iso,
            },
        ]
    )
    # Two parsed resumes belonging to the SAME recent candidate -> distinct candidates_processed must be 1
    store.resumes.extend(
        [
            {
                "id": str(uuid4()),
                "organization_id": org_a,
                "candidate_id": cand_recent,
                "parse_status": "parsed",
                "created_at": recent_iso,
            },
            {
                "id": str(uuid4()),
                "organization_id": org_a,
                "candidate_id": cand_recent,
                "parse_status": "parsed",
                "created_at": recent_iso,
            },
        ]
    )
    store.jobs.append(
        {"id": job_id, "organization_id": org_a, "title": "Staff ML Engineer", "status": "open", "created_at": old_iso}
    )
    store.candidate_job_matches.extend(
        [
            {
                "id": str(uuid4()),
                "organization_id": org_a,
                "job_id": job_id,
                "candidate_id": cand_recent,
                "overall_score": 90.0,
                "model_version": "gemini-2.5-flash",
                "created_at": recent_iso,
            },
            {
                "id": str(uuid4()),
                "organization_id": org_a,
                "job_id": job_id,
                "candidate_id": cand_old,
                "overall_score": 60.0,
                "model_version": "gemini-2.5-flash",
                "created_at": old_iso,
            },
        ]
    )
    store.interview_events.append(
        {
            "id": str(uuid4()),
            "organization_id": org_a,
            "candidate_id": cand_recent,
            "job_id": job_id,
            "scheduled_start": (now + timedelta(days=2)).isoformat(),
            "interview_type": "technical",
            "status": "scheduled",
        }
    )

    client = build_test_client(make_test_settings(), transport_handler=store.handle)
    headers = {"Authorization": f"Bearer {mint_jwt(sub=seeded['users']['owner'], email='owner@alpha.ai')}"}

    # 30d window excludes 45-day-old candidate & match, counts distinct processed candidate = 1, enriches names
    resp_30d = client.get("/api/v1/dashboard/overview?date_range=30d", headers=headers)
    assert resp_30d.status_code == 200
    d30 = resp_30d.json()
    assert d30["counts"]["candidates"] == 1
    assert d30["counts"]["resumes"] == 2
    assert d30["counts"]["candidates_processed"] == 1
    assert d30["counts"]["avg_match_score"] == 90.0
    assert d30["counts"]["upcoming_interviews"] == 1
    assert {b["stage"]: b["count"] for b in d30["pipeline_breakdown"]}["matched"] == 1
    assert {b["stage"]: b["count"] for b in d30["pipeline_breakdown"]}["hired"] == 0
    assert d30["recent_job_matches"][0]["candidate_name"] == "Priya Nair"
    assert d30["recent_job_matches"][0]["job_title"] == "Staff ML Engineer"
    assert d30["upcoming_interviews"][0]["candidate_name"] == "Priya Nair"
    assert d30["upcoming_interviews"][0]["job_title"] == "Staff ML Engineer"

    # all window includes both
    resp_all = client.get("/api/v1/dashboard/overview?date_range=all", headers=headers)
    assert resp_all.status_code == 200
    dall = resp_all.json()
    assert dall["counts"]["candidates"] == 2
    assert dall["counts"]["avg_match_score"] == 75.0


def test_dashboard_paginates_past_1000_postgrest_row_limit() -> None:
    store = Phase2SupabaseStore()
    seeded = _seed_org_and_users(store)
    org_a = seeded["org_a"]
    now_iso = datetime.now(timezone.utc).isoformat()

    for idx in range(1050):
        store.candidates.append(
            {
                "id": str(uuid4()),
                "organization_id": org_a,
                "full_name": f"Candidate {idx}",
                "pipeline_stage": "parsed" if idx < 600 else "new",
                "created_at": now_iso,
            }
        )

    def capped_1000_handler(request: httpx.Request) -> httpx.Response:
        # Simulate real PostgREST 1,000-row max-rows cap per GET request
        resp = store.handle(request)
        if request.method == "GET" and "count=exact" not in request.headers.get("Prefer", ""):
            data = resp.json()
            if isinstance(data, list) and len(data) > 1000:
                return httpx.Response(resp.status_code, json=data[:1000], headers=dict(resp.headers))
        return resp

    client = build_test_client(make_test_settings(), transport_handler=capped_1000_handler)
    headers = {"Authorization": f"Bearer {mint_jwt(sub=seeded['users']['owner'], email='owner@alpha.ai')}"}
    resp = client.get("/api/v1/dashboard/overview?date_range=all", headers=headers)
    assert resp.status_code == 200
    body = resp.json()
    stage_map = {item["stage"]: item["count"] for item in body["pipeline_breakdown"]}
    assert stage_map["parsed"] == 600
    assert stage_map["new"] == 450


def test_permission_matrix_hiring_manager_and_recruiter_alignment() -> None:
    assert has_permission("recruiter", "jobs", "delete") is False
    assert has_permission("hiring_manager", "jobs", "write") is False
    assert has_permission("hiring_manager", "approvals", "write") is False
    assert has_permission("hiring_manager", "approvals", "review") is True
