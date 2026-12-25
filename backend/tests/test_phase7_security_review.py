"""Security-focused regression tests for Phase 7 interview scheduling & human approvals."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import uuid4

from tests.test_phase6_approvals_interviews_evals import _auth, _make_client, _seed_org_fixture


def test_duplicate_pending_approval_blocked_and_missing_hash_rejected() -> None:
    store, ids = _seed_org_fixture()
    client = _make_client(store)

    body = {
        "action_type": "draft_outreach",
        "target_entity_type": "candidate",
        "target_entity_id": ids["candidate_a"],
        "recipient": "priya@example.com",
        "payload": {"subject": "Intro", "body": "Sensitive outreach body text"},
    }
    first = client.post("/api/v1/approvals", headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"), json=body)
    assert first.status_code == 201

    # Duplicate identical pending request rejected (409)
    dupe = client.post("/api/v1/approvals", headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"), json=body)
    assert dupe.status_code == 409

    # Strip payload_hash directly in store to simulate tampering / legacy NULL hash
    approval_id = first.json()["id"]
    row = next(r for r in store.approval_requests if r["id"] == approval_id)
    row["payload_hash"] = None

    blocked = client.post(
        f"/api/v1/approvals/{approval_id}/decision",
        headers=_auth(ids["hm"], ids["org_a"], "hiring_manager"),
        json={"decision": "approved"},
    )
    assert blocked.status_code == 409
    assert any(a["action"] == "approval.tamper_detected" for a in store.audit_logs)


def test_legacy_action_tool_log_is_redacted_and_interview_rejects_mismatched_approval() -> None:
    store, ids = _seed_org_fixture()
    client = _make_client(store)

    # Create & approve draft_outreach (legacy path) -> body must be redacted in agent_tool_logs
    outreach = client.post(
        "/api/v1/approvals",
        headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"),
        json={
            "action_type": "draft_outreach",
            "target_entity_type": "candidate",
            "target_entity_id": ids["candidate_a"],
            "payload": {"subject": "Offer", "body": "TOP_SECRET_OFFER_COMPENSATION"},
        },
    )
    assert outreach.status_code == 201
    outreach_id = outreach.json()["id"]
    dec = client.post(
        f"/api/v1/approvals/{outreach_id}/decision",
        headers=_auth(ids["admin"], ids["org_a"], "admin"),
        json={"decision": "approved"},
    )
    assert dec.status_code == 200
    assert dec.json()["status"] == "executed"
    assert len(store.agent_tool_logs) == 1
    assert "TOP_SECRET_OFFER_COMPENSATION" not in str(store.agent_tool_logs[0]["tool_input"])

    # Cannot link draft_outreach approval to an interview creation
    bad_action = client.post(
        "/api/v1/interviews",
        headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"),
        json={
            "candidate_id": ids["candidate_a"],
            "approval_request_id": outreach_id,
            "scheduled_start": "2026-12-29T10:00:00Z",
            "scheduled_end": "2026-12-29T11:00:00Z",
        },
    )
    assert bad_action.status_code == 409

    # Create an approved schedule_interview for candidate_a, try linking to candidate_b's org/another candidate
    cand_2 = str(uuid4())
    store.candidates.append(
        {"id": cand_2, "organization_id": ids["org_a"], "full_name": "Other Cand", "pipeline_stage": "new"}
    )
    sched = client.post(
        "/api/v1/approvals",
        headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"),
        json={
            "action_type": "schedule_interview",
            "target_entity_type": "candidate",
            "target_entity_id": ids["candidate_a"],
            "payload": {
                "scheduled_start": "2026-12-30T10:00:00Z",
                "scheduled_end": "2026-12-30T11:00:00Z",
            },
        },
    )
    assert sched.status_code == 201
    sched_id = sched.json()["id"]
    assert client.post(
        f"/api/v1/approvals/{sched_id}/decision",
        headers=_auth(ids["admin"], ids["org_a"], "admin"),
        json={"decision": "approved"},
    ).status_code == 200

    wrong_cand = client.post(
        "/api/v1/interviews",
        headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"),
        json={
            "candidate_id": cand_2,
            "approval_request_id": sched_id,
            "scheduled_start": "2026-12-31T10:00:00Z",
            "scheduled_end": "2026-12-31T11:00:00Z",
        },
    )
    assert wrong_cand.status_code == 409


def test_cancel_expired_approval_marks_expired_and_pending_list_excludes_it() -> None:
    store, ids = _seed_org_fixture()
    client = _make_client(store)

    req = client.post(
        "/api/v1/approvals",
        headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"),
        json={
            "action_type": "update_candidate_stage",
            "target_entity_type": "candidate",
            "target_entity_id": ids["candidate_a"],
            "payload": {"pipeline_stage": "offer"},
        },
    )
    assert req.status_code == 201
    aid = req.json()["id"]
    past = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
    next(r for r in store.approval_requests if r["id"] == aid)["expires_at"] = past

    cancel = client.post(f"/api/v1/approvals/{aid}/cancel", headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"))
    assert cancel.status_code == 409
    assert next(r for r in store.approval_requests if r["id"] == aid)["status"] == "expired"

    # Re-create another expired pending row and verify list(status=pending) excludes it & adjusts total
    req2 = client.post(
        "/api/v1/approvals",
        headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"),
        json={
            "action_type": "update_candidate_stage",
            "target_entity_type": "candidate",
            "target_entity_id": ids["candidate_a"],
            "payload": {"pipeline_stage": "offer"},
        },
    )
    assert req2.status_code == 201
    aid2 = req2.json()["id"]
    next(r for r in store.approval_requests if r["id"] == aid2)["expires_at"] = past

    pending_list = client.get(
        "/api/v1/approvals?status=pending",
        headers=_auth(ids["admin"], ids["org_a"], "admin"),
    )
    assert pending_list.status_code == 200
    assert pending_list.json()["items"] == []
    assert pending_list.json()["total"] == 0
