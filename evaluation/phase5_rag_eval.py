"""Phase 5 RAG Retrieval Evaluation Harness (offline CI baseline + live Gemini embeddings).

Usage:
    backend\\.venv\\Scripts\\python.exe evaluation/phase5_rag_eval.py --mode offline
    backend\\.venv\\Scripts\\python.exe evaluation/phase5_rag_eval.py --mode live
"""

from __future__ import annotations

import argparse
import asyncio
import json
import math
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any
from uuid import uuid4

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings
from app.rag.chunker import StructureAwareResumeChunker
from app.rag.embeddings import GeminiEmbeddingProvider, l2_normalize
from app.rag.grounded_qa import build_citations_from_chunks
from app.schemas.rag import RagSearchResultItem

DATASET_PATH = Path(__file__).resolve().parent / "rag_eval_dataset.json"
_TOKEN_RE = re.compile(r"[a-z0-9+#.]{2,}")
_STOPWORDS = frozenset(
    {
        "the",
        "and",
        "for",
        "with",
        "who",
        "has",
        "have",
        "find",
        "that",
        "from",
        "into",
        "over",
        "using",
        "built",
        "senior",
        "experienced",
        "experience",
        "candidates",
        "candidate",
    }
)


def _tokenize(text: str) -> list[str]:
    return [t for t in _TOKEN_RE.findall((text or "").lower()) if t not in _STOPWORDS]


def _cosine_dense(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na <= 0.0 or nb <= 0.0:
        return 0.0
    return dot / (na * nb)


def _token_cosine(query_text: str, doc_text: str) -> float:
    qc = Counter(_tokenize(query_text))
    dc = Counter(_tokenize(doc_text))
    if not qc or not dc:
        return 0.0
    dot = sum(qc[k] * dc[k] for k in qc.keys() & dc.keys())
    nq = math.sqrt(sum(v * v for v in qc.values()))
    nd = math.sqrt(sum(v * v for v in dc.values()))
    if nq <= 0.0 or nd <= 0.0:
        return 0.0
    return dot / (nq * nd)


def _load_dataset(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


async def evaluate(mode: str, top_k: int, min_similarity: float) -> dict[str, Any]:
    dataset = _load_dataset(DATASET_PATH)
    chunker = StructureAwareResumeChunker(chunk_size=600, overlap=100)
    org_id = uuid4()

    chunk_records: list[dict[str, Any]] = []
    for resume in dataset["resumes"]:
        chunks = chunker.chunk(resume["text"])
        resume_uuid = uuid4()
        cand_uuid = uuid4()
        for ch in chunks:
            chunk_records.append(
                {
                    "id": uuid4(),
                    "organization_id": org_id,
                    "resume_id_key": resume["id"],
                    "resume_uuid": resume_uuid,
                    "candidate_uuid": cand_uuid,
                    "candidate_name": resume["candidate_name"],
                    "candidate_title": resume["candidate_title"],
                    "file_name": resume["file_name"],
                    "chunk_index": ch.chunk_index,
                    "content": ch.content,
                    "metadata": ch.metadata,
                }
            )

    embedding_model = "offline-token-cosine"
    doc_vectors: list[list[float]] = []
    query_vectors: dict[str, list[float]] = {}

    if mode == "live":
        settings = get_settings()
        provider = GeminiEmbeddingProvider(settings)
        embedding_model = f"{provider.model_name} ({provider.dimensions}d)"
        doc_vectors = await provider.embed_documents([c["content"] for c in chunk_records])
        for q in dataset["queries"]:
            query_vectors[q["id"]] = l2_normalize(await provider.embed_query(q["query"]))

    recall_scores: list[float] = []
    hit_scores: list[float] = []
    rr_scores: list[float] = []
    no_result_correct = 0
    no_result_total = 0
    citation_correct = 0
    citation_total = 0
    query_reports: list[dict[str, Any]] = []

    for q in dataset["queries"]:
        scored: list[tuple[float, dict[str, Any]]] = []
        for idx, rec in enumerate(chunk_records):
            if mode == "live":
                sim = _cosine_dense(query_vectors[q["id"]], doc_vectors[idx])
            else:
                sim = _token_cosine(q["query"], rec["content"])
            if sim >= min_similarity:
                scored.append((sim, rec))

        scored.sort(key=lambda pair: pair[0], reverse=True)
        top_hits = scored[:top_k]

        # Build citations and verify structural integrity (1..len(top_hits), matching chunk IDs)
        search_items = [
            RagSearchResultItem(
                id=rec["id"],
                organization_id=org_id,
                resume_id=rec["resume_uuid"],
                candidate_id=rec["candidate_uuid"],
                candidate_name=rec["candidate_name"],
                candidate_title=rec["candidate_title"],
                resume_file_name=rec["file_name"],
                chunk_index=rec["chunk_index"],
                content=rec["content"],
                excerpt=rec["content"][:200],
                similarity=max(-1.0, min(1.0, sim)),
                metadata=rec["metadata"],
                embedding_model=embedding_model,
                embedding_dimensions=768,
            )
            for sim, rec in top_hits
        ]
        citations = build_citations_from_chunks(search_items)
        citations_valid = len(citations) == len(top_hits) and all(
            c.citation_index == i + 1 and c.chunk_id == top_hits[i][1]["id"]
            for i, c in enumerate(citations)
        )
        citation_total += 1
        if citations_valid:
            citation_correct += 1

        retrieved_resume_ids = [rec["resume_id_key"] for _, rec in top_hits]
        unique_ranked: list[str] = []
        for rid in retrieved_resume_ids:
            if rid not in unique_ranked:
                unique_ranked.append(rid)

        expected = list(q["expected_resume_ids"])
        if q["expect_no_result"]:
            no_result_total += 1
            passed = len(top_hits) == 0
            if passed:
                no_result_correct += 1
            query_reports.append(
                {
                    "id": q["id"],
                    "expect_no_result": True,
                    "returned": unique_ranked,
                    "top_similarity": round(top_hits[0][0], 4) if top_hits else 0.0,
                    "passed": passed,
                }
            )
        else:
            expected_set = set(expected)
            found_set = expected_set & set(unique_ranked)
            recall = len(found_set) / len(expected_set) if expected_set else 1.0
            hit = 1.0 if found_set else 0.0
            rr = 0.0
            for rank, rid in enumerate(unique_ranked, start=1):
                if rid in expected_set:
                    rr = 1.0 / rank
                    break
            recall_scores.append(recall)
            hit_scores.append(hit)
            rr_scores.append(rr)
            query_reports.append(
                {
                    "id": q["id"],
                    "expect_no_result": False,
                    "expected": expected,
                    "returned": unique_ranked[:3],
                    "top_similarity": round(top_hits[0][0], 4) if top_hits else 0.0,
                    "recall": round(recall, 3),
                    "rr": round(rr, 3),
                }
            )

    summary = {
        "mode": mode,
        "embedding_model": embedding_model,
        "resumes": len(dataset["resumes"]),
        "chunks": len(chunk_records),
        "top_k": top_k,
        "min_similarity": min_similarity,
        "recall_at_k": round(sum(recall_scores) / max(1, len(recall_scores)), 4),
        "hit_at_k": round(sum(hit_scores) / max(1, len(hit_scores)), 4),
        "mrr": round(sum(rr_scores) / max(1, len(rr_scores)), 4),
        "no_result_precision": round(no_result_correct / max(1, no_result_total), 4),
        "citation_correctness": round(citation_correct / max(1, citation_total), 4),
        "queries": query_reports,
    }
    return summary


def main() -> int:
    parser = argparse.ArgumentParser(description="HirePilot AI Phase 5 RAG Evaluation")
    parser.add_argument("--mode", choices=["offline", "live"], default="offline")
    parser.add_argument("--top-k", type=int, default=3)
    parser.add_argument("--min-similarity", type=float, default=None)
    args = parser.parse_args()

    default_min_sim = 0.66 if args.mode == "live" else 0.25
    min_sim = args.min_similarity if args.min_similarity is not None else default_min_sim

    result = asyncio.run(evaluate(args.mode, args.top_k, min_sim))
    print(f"Phase 5 RAG Evaluation ({result['mode']} | {result['embedding_model']})")
    print(f"Corpus: {result['resumes']} resumes, {result['chunks']} chunks | top_k={result['top_k']} | min_sim={result['min_similarity']}")
    print(f"Recall@K:            {result['recall_at_k']:.4f}")
    print(f"Hit@K:               {result['hit_at_k']:.4f}")
    print(f"MRR:                 {result['mrr']:.4f}")
    print(f"No-Result Precision: {result['no_result_precision']:.4f}")
    print(f"Citation Correctness:{result['citation_correctness']:.4f}")
    print("-" * 60)
    for row in result["queries"]:
        if row["expect_no_result"]:
            print(
                f"[NO-RESULT] {row['id']}: passed={row['passed']} "
                f"returned={row['returned']} top_sim={row['top_similarity']}"
            )
        else:
            print(
                f"[MATCH]     {row['id']}: recall={row['recall']} rr={row['rr']} "
                f"returned={row['returned']} expected={row['expected']} top_sim={row['top_similarity']}"
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
