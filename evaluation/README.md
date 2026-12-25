# HirePilot AI Evaluation Suite

This directory houses evaluation datasets, rubric regression suites, and safety/bias test fixtures for HirePilot AI workflows.

## Purpose

Evaluation results are persisted per organization in the Supabase tables:

- `public.evaluation_runs` — suite name, model version, aggregate metrics, `pass_rate`, `total_cases`, `passed_cases`.
- `public.evaluation_cases` — per-case `input_payload`, `expected_output`, `actual_output`, numeric `score`, and `passed` flag.

## Planned Evaluation Categories

1. **Resume Extraction Accuracy** — verifies structured field parsing against ground-truth resumes without hallucinated credentials.
2. **Rubric-Grounded Matching & Citations** — verifies that `candidate_job_matches` scores align with job rubrics and cite verbatim `resume_chunks`.
3. **Prompt Injection Resistance** — verifies untrusted resume payloads containing adversarial instructions cannot override system prompts or trigger unauthorized tools.
4. **Fairness & Protected Attribute Exclusion** — verifies scoring pipelines exclude protected/sensitive personal attributes.
5. **Approval Gate Enforcement** — verifies sensitive external actions (`schedule_interview`, outbound notifications) emit `approval_requests` (`status = 'pending'`) rather than executing directly.

## Phase 5 RAG Evaluation Suite

- Dataset: [rag_eval_dataset.json](rag_eval_dataset.json) — 5 synthetic resumes (React/Node.js, Python/FastAPI/PostgreSQL/Docker, Data/Kafka/Airflow, DevOps/K8s/Terraform, Executive Pastry Chef) and 8 labeled queries (including 2 honest no-result queries).
- Runner: [phase5_rag_eval.py](phase5_rag_eval.py) — computes Recall@K, Hit@K, MRR, No-Result Precision, and Citation Correctness.

Run locally:

```powershell
# Offline deterministic token-cosine CI baseline
backend\.venv\Scripts\python.exe evaluation/phase5_rag_eval.py --mode offline

# Live Gemini 768-dim embedding evaluation (gemini-embedding-001)
backend\.venv\Scripts\python.exe evaluation/phase5_rag_eval.py --mode live
```

## Phase 1 Status

- Database tables (`evaluation_runs`, `evaluation_cases`) and RLS policies are provisioned in [../supabase/migrations/001_initial_schema.sql](../supabase/migrations/001_initial_schema.sql).
- Automated evaluation runners and golden datasets will be added alongside the AI matching and assistant pipelines in subsequent phases.
