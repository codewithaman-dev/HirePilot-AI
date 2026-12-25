-- Phase 8: Evaluation Telemetry, Cost Tracking & Agent Monitoring Extensions
-- Idempotent incremental migration extending evaluation_runs, evaluation_cases, and agent_runs.

begin;

alter table public.evaluation_runs
  add column if not exists status text not null default 'completed',
  add column if not exists latency_ms integer check (latency_ms is null or latency_ms >= 0),
  add column if not exists token_usage jsonb not null default '{}'::jsonb,
  add column if not exists estimated_cost_usd numeric(10, 6),
  add column if not exists telemetry_available boolean not null default false,
  add column if not exists report_summary text;

alter table public.evaluation_cases
  add column if not exists category text,
  add column if not exists latency_ms integer check (latency_ms is null or latency_ms >= 0);

create index if not exists idx_evaluation_cases_org_run_category
  on public.evaluation_cases (organization_id, evaluation_run_id, category);

alter table public.agent_runs
  add column if not exists estimated_cost_usd numeric(10, 6),
  add column if not exists error_message text;

commit;
