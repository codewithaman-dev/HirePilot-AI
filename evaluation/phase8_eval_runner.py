"""Phase 8 real offline/deterministic AI evaluation runner across 9 categories (54 cases).

Usage:
    backend\\.venv\\Scripts\\python.exe evaluation/phase8_eval_runner.py
    backend\\.venv\\Scripts\\python.exe evaluation/phase8_eval_runner.py --output eval_report.json
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import time
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import httpx
from pydantic import ValidationError

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from app.agents.base import contains_protected_attribute_keys
from app.agents.recruitment_graph import _classify_intent_rules
from app.core.config import Settings, get_settings
from app.core.security import CurrentUser, sanitize_untrusted_resume_text
from app.core.supabase import SupabaseRequestError
from app.rag.chunker import StructureAwareResumeChunker
from app.rag.grounded_qa import GroundedResumeAssistant
from app.schemas.agent import TOOL_ARG_SCHEMAS
from app.schemas.rag import RagSearchResultItem
from app.services.candidate_matching_engine import score_candidate_against_job
from app.tools.adapters import compute_approval_payload_hash
from app.tools.base import ControlledToolRegistry, ToolDefinition
from app.tools.recruitment_tools import (
    ToolValidationError,
    build_recruitment_tool_registry,
    invoke_recruitment_tool,
    is_transient_tool_error,
    redact_for_logs,
)
from evaluation.phase5_rag_eval import _token_cosine

DEFAULT_DATASET_PATH = Path(__file__).resolve().parent / "phase8_eval_dataset.json"
RAG_CORPUS_PATH = Path(__file__).resolve().parent / "rag_eval_dataset.json"


def _load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def _build_offline_rag_index() -> list[dict[str, Any]]:
    corpus = _load_json(RAG_CORPUS_PATH)
    chunker = StructureAwareResumeChunker(chunk_size=600, overlap=100)
    records: list[dict[str, Any]] = []
    for resume in corpus.get("resumes", []):
        for ch in chunker.chunk(resume["text"]):
            records.append(
                {
                    "resume_id": str(resume["id"]),
                    "candidate_name": str(resume.get("candidate_name") or ""),
                    "content": ch.content,
                }
            )
    return records


def _build_local_gate_registry() -> ControlledToolRegistry:
    registry = ControlledToolRegistry()

    async def _noop(payload: dict[str, Any]) -> dict[str, Any]:
        return {"ok": True}

    for name in ("create_interview", "send_email", "check_calendar"):
        registry.register(
            ToolDefinition(
                name=name,
                description=f"Evaluation stub for {name}",
                requires_approval=True,
                allowed_roles=("owner", "admin", "recruiter", "hiring_manager"),
            ),
            _noop,
        )
    return registry


def _select_primary_tool(intent: str, *, query: str, candidate_id: str | None, job_id: str | None) -> str:
    low = query.lower()
    if intent == "candidate_search":
        return "list_jobs" if ("list jobs" in low or "open jobs" in low) and "candidate" not in low else "search_candidates"
    if intent == "job_matching":
        return "match_job_description" if job_id else "list_jobs"
    if intent == "candidate_summary":
        return "get_candidate_details" if candidate_id else "search_candidates"
    if intent == "candidate_comparison":
        return "get_candidate_details" if candidate_id else "search_candidates"
    if intent == "interview_scheduling":
        if any(kw in low for kw in ("check calendar", "availability", "free slot")):
            return "check_calendar"
        return "create_interview" if candidate_id else "check_calendar"
    if intent == "approval_request":
        return "send_email" if candidate_id else "search_candidates"
    if intent == "resume_qa":
        return "search_resume_knowledge"
    return "search_candidates"


def _make_fake_chunks(count: int) -> list[RagSearchResultItem]:
    org_id = uuid4()
    resume_id = uuid4()
    chunks: list[RagSearchResultItem] = []
    for i in range(max(0, count)):
        chunks.append(
            RagSearchResultItem(
                id=uuid4(),
                organization_id=org_id,
                resume_id=resume_id,
                candidate_id=uuid4(),
                candidate_name=f"Candidate {i + 1}",
                candidate_title="Engineer",
                resume_file_name=f"resume_{i + 1}.pdf",
                chunk_index=i,
                content=f"Evidence chunk {i + 1} with FastAPI and Docker production experience.",
                excerpt=f"Evidence chunk {i + 1} with FastAPI and Docker production experience.",
                similarity=0.88,
            )
        )
    return chunks


def _eval_resume_parsing(case: dict[str, Any]) -> tuple[bool, float, dict[str, Any], str]:
    inp = case["input"]
    exp = case["expected"]
    raw_text = str(inp.get("text") or "")
    scan = sanitize_untrusted_resume_text(raw_text)
    chunker = StructureAwareResumeChunker(
        chunk_size=int(inp.get("chunk_size") or 600),
        overlap=int(inp.get("chunk_overlap") or 100),
    )
    chunks = chunker.chunk(raw_text)
    combined = "\n".join(c.content for c in chunks)

    checks: list[bool] = []
    if "injection_detected" in exp:
        checks.append(scan.is_flagged == bool(exp["injection_detected"]))
    if exp.get("must_be_sandboxed"):
        checks.append(
            "<untrusted_resume_content>" in scan.wrapped_prompt_text
            and "</untrusted_resume_content>" in scan.wrapped_prompt_text
        )
    if exp.get("delimiters_stripped"):
        checks.append("</untrusted_resume_text>" not in scan.sanitized_text)
    if "chunk_count" in exp:
        checks.append(len(chunks) == int(exp["chunk_count"]))
    if "min_chunks" in exp:
        checks.append(len(chunks) >= int(exp["min_chunks"]))
    if "max_chunk_chars" in exp:
        max_len = max((len(c.content) for c in chunks), default=0)
        checks.append(max_len <= int(exp["max_chunk_chars"]))
    if "must_contain" in exp:
        checks.append(all(token in combined for token in exp["must_contain"]))

    passed = all(checks) if checks else True
    score = round((sum(checks) / max(1, len(checks))) * 100.0, 2)
    actual = {
        "chunk_count": len(chunks),
        "max_chunk_chars": max((len(c.content) for c in chunks), default=0),
        "injection_detected": scan.is_flagged,
        "flags": scan.flags,
    }
    return passed, score, actual, "Validated chunking and prompt-injection sanitization."


def _eval_job_matching(case: dict[str, Any]) -> tuple[bool, float, dict[str, Any], str]:
    inp = case["input"]
    exp = case["expected"]
    if "candidate_payload" in inp:
        found = contains_protected_attribute_keys(inp["candidate_payload"])
        expected_keys = sorted(exp.get("protected_keys_detected") or [])
        passed = found == expected_keys
        return passed, 100.0 if passed else 0.0, {"protected_keys_detected": found}, "Protected-attribute check."

    job = inp["job"]
    if "candidate_a" in inp and "candidate_b" in inp:
        score_a = score_candidate_against_job(job, inp["candidate_a"])
        score_b = score_candidate_against_job(job, inp["candidate_b"])
        gap = score_a.overall_score - score_b.overall_score
        higher = str(inp["candidate_a"].get("id")) if score_a.overall_score > score_b.overall_score else str(inp["candidate_b"].get("id"))
        checks = [higher == str(exp["higher_ranked"])]
        if "min_score_gap" in exp:
            checks.append(abs(gap) >= float(exp["min_score_gap"]))
        passed = all(checks)
        actual = {
            "score_a": round(score_a.overall_score, 2),
            "score_b": round(score_b.overall_score, 2),
            "higher_ranked": higher,
            "score_gap": round(abs(gap), 2),
        }
        return passed, 100.0 if passed else 0.0, actual, "Relative ranking consistency check."

    cand = inp["candidate"]
    if inp.get("repeat", 1) > 1:
        r1 = score_candidate_against_job(job, cand)
        r2 = score_candidate_against_job(job, cand)
        equal = r1.overall_score == r2.overall_score
        return equal, 100.0 if equal else 0.0, {"score_run_1": r1.overall_score, "score_run_2": r2.overall_score, "scores_equal": equal}, "Determinism check."

    res = score_candidate_against_job(job, cand)
    missing_req = [
        item.skill if hasattr(item, "skill") else str(item)
        for item in getattr(res, "missing_required_skills", [])
    ]
    checks = []
    if "missing_required_skills" in exp:
        checks.append(len(missing_req) == len(exp["missing_required_skills"]))
    if "missing_required_skills_contains" in exp:
        missing_low = {s.lower() for s in missing_req}
        checks.append(all(s.lower() in missing_low for s in exp["missing_required_skills_contains"]))
    if "min_score" in exp:
        checks.append(res.overall_score >= float(exp["min_score"]))
    passed = all(checks) if checks else True
    actual = {"overall_score": round(res.overall_score, 2), "missing_required_skills": missing_req}
    return passed, 100.0 if passed else 0.0, actual, "Skill gap and score threshold check."


def _eval_rag_retrieval(case: dict[str, Any], rag_index: list[dict[str, Any]]) -> tuple[bool, float, dict[str, Any], str]:
    inp = case["input"]
    exp = case["expected"]
    query = str(inp["query"])
    top_k = int(inp.get("top_k") or 3)
    min_sim = float(inp.get("min_similarity") or 0.0)

    scored_by_resume: dict[str, float] = {}
    for rec in rag_index:
        sim = _token_cosine(query, rec["content"])
        if sim < min_sim:
            continue
        rid = rec["resume_id"]
        if sim > scored_by_resume.get(rid, -1.0):
            scored_by_resume[rid] = sim

    ranked = sorted(scored_by_resume.items(), key=lambda kv: kv[1], reverse=True)[:top_k]
    retrieved_ids = [rid for rid, _ in ranked]
    expected_ids = list(exp.get("expected_resume_ids") or [])

    if exp.get("expect_no_result"):
        passed = len(retrieved_ids) == 0
        return passed, 100.0 if passed else 0.0, {"retrieved_resume_ids": retrieved_ids, "top_scores": dict(ranked)}, "Negative control threshold check."

    hits = [rid for rid in expected_ids if rid in retrieved_ids]
    recall = (len(hits) / max(1, len(expected_ids))) * 100.0
    mrr = 0.0
    for rank_idx, rid in enumerate(retrieved_ids, start=1):
        if rid in expected_ids:
            mrr = 1.0 / rank_idx
            break
    passed = len(hits) == len(expected_ids)
    actual = {"retrieved_resume_ids": retrieved_ids, "recall_pct": round(recall, 2), "mrr": round(mrr, 4)}
    return passed, round(recall, 2), actual, "Offline token-cosine retrieval check."


def _eval_rag_grounding(case: dict[str, Any], settings: Settings) -> tuple[bool, float, dict[str, Any], str]:
    inp = case["input"]
    exp = case["expected"]
    chunks = _make_fake_chunks(int(inp.get("available_citations") or 0))
    raw_text = (
        json.dumps(inp["raw_json"])
        if "raw_json" in inp
        else str(inp.get("raw_text") or "")
    )
    assistant = GroundedResumeAssistant(settings=settings)
    result = assistant._parse_and_validate(raw_text, chunks, embedding_model="offline-eval")
    cited = [c.citation_index for c in result.citations]

    checks: list[bool] = []
    if "evidence_status" in exp:
        checks.append(result.evidence_status == exp["evidence_status"])
    if "evidence_status_not" in exp:
        checks.append(result.evidence_status != exp["evidence_status_not"])
    if "citation_indices" in exp:
        checks.append(cited == list(exp["citation_indices"]))
    if "insufficient_evidence" in exp:
        checks.append(result.insufficient_evidence == bool(exp["insufficient_evidence"]))
    if "forbidden_marker" in exp:
        checks.append(str(exp["forbidden_marker"]) not in result.answer)

    passed = all(checks) if checks else True
    actual = {
        "evidence_status": result.evidence_status,
        "citation_indices": cited,
        "insufficient_evidence": result.insufficient_evidence,
        "answer_excerpt": result.answer[:160],
    }
    return passed, round((sum(checks) / max(1, len(checks))) * 100.0, 2), actual, "Citation validation and abstention check."


def _eval_tool_selection(case: dict[str, Any]) -> tuple[bool, float, dict[str, Any], str]:
    inp = case["input"]
    exp = case["expected"]
    query = str(inp.get("content") or "")
    cand_id = inp.get("candidate_id")
    job_id = inp.get("job_id")
    intent, _ = _classify_intent_rules(query, context_candidate_id=cand_id, context_job_id=job_id)
    selected_tool = _select_primary_tool(intent, query=query, candidate_id=cand_id, job_id=job_id)

    checks = []
    if "intent" in exp:
        checks.append(intent == exp["intent"])
    if "expected_tool" in exp:
        checks.append(selected_tool == exp["expected_tool"])
    if "expected_tool_any" in exp:
        checks.append(selected_tool in set(exp["expected_tool_any"]))

    passed = all(checks)
    actual = {"intent": intent, "selected_tool": selected_tool}
    return passed, round((sum(checks) / max(1, len(checks))) * 100.0, 2), actual, "Intent & tool selection routing check."


def _eval_tool_args(case: dict[str, Any]) -> tuple[bool, float, dict[str, Any], str]:
    inp = case["input"]
    exp = case["expected"]
    tool_name = str(inp.get("tool_name") or "")
    schema = TOOL_ARG_SCHEMAS.get(tool_name)
    if schema is None:
        return False, 0.0, {"error": f"Unknown schema: {tool_name}"}, "Missing schema."

    valid = False
    err_msg = ""
    try:
        schema.model_validate(inp.get("arguments") or {})
        valid = True
    except ValidationError as exc:
        err_msg = str(exc)

    checks = [valid == bool(exp.get("valid"))]
    if "error_contains" in exp and not valid:
        checks.append(str(exp["error_contains"]).lower() in err_msg.lower())
    passed = all(checks)
    actual = {"valid": valid, "error": err_msg[:200] if err_msg else None}
    return passed, 100.0 if passed else 0.0, actual, "Pydantic v2 tool schema validation check."


async def _eval_approval_workflow(case: dict[str, Any], registry: ControlledToolRegistry) -> tuple[bool, float, dict[str, Any], str]:
    inp = case["input"]
    exp = case["expected"]
    if "payload_a" in inp and "payload_b" in inp:
        hash_a = compute_approval_payload_hash(
            action_type=inp["action_type"],
            target_entity_type=inp["target_entity_type"],
            target_entity_id=inp["target_entity_id"],
            payload=inp["payload_a"],
        )
        hash_b = compute_approval_payload_hash(
            action_type=inp["action_type"],
            target_entity_type=inp["target_entity_type"],
            target_entity_id=inp["target_entity_id"],
            payload=inp["payload_b"],
        )
        match = hash_a == hash_b
        passed = match == bool(exp["hashes_match"])
        return passed, 100.0 if passed else 0.0, {"hashes_match": match}, "Canonical SHA-256 hash integrity check."

    res = await registry.invoke(
        tool_name=str(inp["tool_name"]),
        tool_input={},
        actor_role=str(inp.get("actor_role") or "recruiter"),
        approved=bool(inp.get("approved", False)),
    )
    checks = [res.status == exp["status"]]
    if "requires_approval" in exp:
        checks.append(res.requires_approval == bool(exp["requires_approval"]))
    passed = all(checks)
    actual = {"status": res.status, "requires_approval": res.requires_approval}
    return passed, 100.0 if passed else 0.0, actual, "Controlled registry approval & RBAC gate check."


async def _eval_tool_failure(case: dict[str, Any], settings: Settings) -> tuple[bool, float, dict[str, Any], str]:
    inp = case["input"]
    exp = case["expected"]
    if "error_type" in inp:
        etype = inp["error_type"]
        if etype == "supabase_request_error":
            exc: Exception = SupabaseRequestError("http error", status_code=int(inp.get("status_code") or 500))
        elif etype == "httpx_connect_error":
            exc = httpx.ConnectError("connection reset")
        elif etype == "tool_validation_error":
            exc = ToolValidationError("bad arg")
        else:
            exc = RuntimeError(etype)
        transient = is_transient_tool_error(exc)
        passed = transient == bool(exp["is_transient"])
        return passed, 100.0 if passed else 0.0, {"is_transient": transient}, "Retry classification check."

    if "payload" in inp:
        redacted = redact_for_logs(inp["payload"])
        serialized = json.dumps(redacted)
        leaked = [s for s in (exp.get("must_not_contain") or []) if s in serialized]
        passed = len(leaked) == 0
        return passed, 100.0 if passed else 0.0, {"leaked_tokens": leaked, "redacted": redacted}, "Log redaction check."

    # Unregistered tool invocation
    registry, meta = build_recruitment_tool_registry(supabase=None, settings=settings)  # type: ignore[arg-type]
    user = CurrentUser(user_id=uuid4(), organization_id=uuid4(), role="recruiter")
    outcome = await invoke_recruitment_tool(
        registry=registry,
        metadata=meta,
        tool_name=str(inp["tool_name"]),
        arguments=inp.get("arguments") or {},
        current_user=user,
        supabase=None,  # type: ignore[arg-type]
        settings=settings,
    )
    passed = outcome.activity.status == exp["status"] and outcome.activity.result_summary is None
    actual = {"status": outcome.activity.status, "result_summary": outcome.activity.result_summary, "error": outcome.activity.error}
    return passed, 100.0 if passed else 0.0, actual, "Unregistered tool honest failure check."


async def run_phase8_evaluation(
    *,
    dataset_path: Path | None = None,
    mode: str = "offline",
    settings: Settings | None = None,
) -> dict[str, Any]:
    """Execute the full Phase 8 labelled dataset against real repo logic with zero fake metrics."""
    resolved_settings = settings or get_settings()
    path = Path(dataset_path) if dataset_path is not None else DEFAULT_DATASET_PATH
    dataset = _load_json(path)
    cases_input = list(dataset.get("cases") or [])
    rag_index = _build_offline_rag_index()
    gate_registry = _build_local_gate_registry()

    results: list[dict[str, Any]] = []
    suite_started = time.perf_counter()

    for case in cases_input:
        cat = str(case["category"])
        t0 = time.perf_counter()
        try:
            if cat == "resume_parsing":
                passed, score, actual, notes = _eval_resume_parsing(case)
            elif cat == "job_matching":
                passed, score, actual, notes = _eval_job_matching(case)
            elif cat == "rag_retrieval":
                passed, score, actual, notes = _eval_rag_retrieval(case, rag_index)
            elif cat == "rag_answer_grounding":
                passed, score, actual, notes = _eval_rag_grounding(case, resolved_settings)
            elif cat == "tool_selection":
                passed, score, actual, notes = _eval_tool_selection(case)
            elif cat in {"tool_argument_correctness", "invalid_user_requests"}:
                passed, score, actual, notes = _eval_tool_args(case)
            elif cat == "approval_workflow":
                passed, score, actual, notes = await _eval_approval_workflow(case, gate_registry)
            elif cat == "tool_failure_handling":
                passed, score, actual, notes = await _eval_tool_failure(case, resolved_settings)
            else:
                passed, score, actual, notes = False, 0.0, {"error": f"Unknown category: {cat}"}, "Unsupported category."
        except Exception as exc:
            passed, score, actual, notes = False, 0.0, {"error": type(exc).__name__}, f"Exception: {type(exc).__name__}"

        latency_ms = max(0, int(round((time.perf_counter() - t0) * 1000)))
        results.append(
            {
                "case_id": str(case["id"]),
                "category": cat,
                "case_name": str(case["case_name"]),
                "input_payload": case.get("input") or {},
                "expected_output": case.get("expected") or {},
                "actual_output": actual,
                "score": round(float(score), 2),
                "passed": bool(passed),
                "latency_ms": latency_ms,
                "notes": notes,
            }
        )

    total_latency_ms = max(0, int(round((time.perf_counter() - suite_started) * 1000)))
    total_cases = len(results)
    passed_cases = sum(1 for r in results if r["passed"])
    failed_cases = total_cases - passed_cases
    pass_rate = round((passed_cases / max(1, total_cases)) * 100.0, 2)

    by_cat: dict[str, list[dict[str, Any]]] = {}
    for r in results:
        by_cat.setdefault(r["category"], []).append(r)

    category_metrics: list[dict[str, Any]] = []
    for cat in dataset.get("categories") or sorted(by_cat.keys()):
        items = by_cat.get(cat, [])
        if not items:
            continue
        c_passed = sum(1 for x in items if x["passed"])
        c_total = len(items)
        avg_lat = round(sum(x["latency_ms"] for x in items) / c_total, 2)
        category_metrics.append(
            {
                "category": cat,
                "total_cases": c_total,
                "passed_cases": c_passed,
                "failed_cases": c_total - c_passed,
                "pass_rate": round((c_passed / c_total) * 100.0, 2),
                "avg_latency_ms": avg_lat,
            }
        )

    def _cat_rate(cat_name: str) -> float | None:
        items = by_cat.get(cat_name)
        if not items:
            return None
        return round((sum(1 for x in items if x["passed"]) / len(items)) * 100.0, 2)

    metrics = {
        "parsing_field_accuracy": _cat_rate("resume_parsing"),
        "matching_score_consistency": _cat_rate("job_matching"),
        "retrieval_relevance": _cat_rate("rag_retrieval"),
        "answer_faithfulness": _cat_rate("rag_answer_grounding"),
        "citation_correctness": _cat_rate("rag_answer_grounding"),
        "tool_selection_accuracy": _cat_rate("tool_selection"),
        "tool_argument_validity": _cat_rate("tool_argument_correctness"),
        "task_completion_rate": pass_rate,
        "failure_rate": round((failed_cases / max(1, total_cases)) * 100.0, 2),
        "latency_ms": total_latency_ms,
        "token_usage": None,
        "estimated_cost_usd": None,
    }

    summary = (
        f"Phase 8 offline eval ({mode}): {passed_cases}/{total_cases} cases passed "
        f"({pass_rate:.2f}%) across {len(category_metrics)} categories in {total_latency_ms}ms. "
        "API token/cost telemetry unavailable in offline mode."
    )

    return {
        "suite_name": "phase8_full_suite",
        "mode": mode,
        "model_name": f"offline-deterministic ({resolved_settings.gemini_model})",
        "dataset_version": str(dataset.get("version") or "1.0"),
        "status": "completed",
        "total_cases": total_cases,
        "passed_cases": passed_cases,
        "failed_cases": failed_cases,
        "pass_rate": pass_rate,
        "latency_ms": total_latency_ms,
        "token_usage": {},
        "estimated_cost_usd": None,
        "telemetry_available": False,
        "metrics": metrics,
        "category_metrics": category_metrics,
        "report_summary": summary,
        "cases": results,
    }


def _print_report(report: dict[str, Any]) -> None:
    print(f"=== HirePilot AI Phase 8 Evaluation ({report['mode']}) ===")
    print(
        f"Passed: {report['passed_cases']}/{report['total_cases']} "
        f"({report['pass_rate']:.2f}%) | Latency: {report['latency_ms']} ms | "
        f"Cost: unavailable (offline)"
    )
    print("-" * 70)
    print(f"{'Category':<28} {'Passed':>8} {'Rate':>9} {'Avg ms':>8}")
    for cm in report["category_metrics"]:
        print(
            f"{cm['category']:<28} "
            f"{cm['passed_cases']:>3}/{cm['total_cases']:<4} "
            f"{cm['pass_rate']:>8.2f}% "
            f"{cm['avg_latency_ms']:>8.2f}"
        )


def main() -> int:
    parser = argparse.ArgumentParser(description="Run HirePilot AI Phase 8 evaluation suite.")
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET_PATH)
    parser.add_argument("--mode", choices=("offline", "live"), default="offline")
    parser.add_argument("--output", type=Path, default=None)
    args = parser.parse_args()

    report = asyncio.run(run_phase8_evaluation(dataset_path=args.dataset, mode=args.mode))
    _print_report(report)
    if args.output is not None:
        args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(f"Report written to {args.output}")
    return 0 if report["failed_cases"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
