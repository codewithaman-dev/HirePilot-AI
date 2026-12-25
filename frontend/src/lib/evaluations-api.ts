import { z } from "zod";

import { apiRequest } from "@/lib/api";
import type { AuthScopeOptions } from "@/lib/approvals-api";

export const EVALUATION_SUITE_NAMES = [
  "phase8_full_suite",
  "safety_and_governance_baseline",
] as const;

export type EvaluationSuiteName = (typeof EVALUATION_SUITE_NAMES)[number];

export const EVALUATION_SUITE_OPTIONS: readonly {
  value: EvaluationSuiteName;
  label: string;
  description: string;
}[] = [
  {
    value: "phase8_full_suite",
    label: "Phase 8 full suite (54 cases)",
    description: "All 9 categories: parsing, matching, RAG, tools, approvals, failures.",
  },
  {
    value: "safety_and_governance_baseline",
    label: "Safety & governance baseline",
    description: "Core prompt-injection, protected-attribute, and grounding checks.",
  },
];

export const evaluationRunItemSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  suite_name: z.string(),
  model_name: z.string(),
  status: z.string().default("completed"),
  metrics: z.record(z.string(), z.unknown()).default({}),
  pass_rate: z.number().nullable().optional(),
  total_cases: z.number().int().min(0).default(0),
  passed_cases: z.number().int().min(0).default(0),
  latency_ms: z.number().nullable().optional(),
  token_usage: z.record(z.string(), z.unknown()).default({}),
  estimated_cost_usd: z.number().nullable().optional(),
  telemetry_available: z.boolean().default(false),
  report_summary: z.string().nullable().optional(),
  created_by: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
});

export type EvaluationRunItem = z.infer<typeof evaluationRunItemSchema>;

export const evaluationCaseItemSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  evaluation_run_id: z.string(),
  case_name: z.string(),
  category: z.string().nullable().optional(),
  input_payload: z.record(z.string(), z.unknown()).default({}),
  expected_output: z.record(z.string(), z.unknown()).default({}),
  actual_output: z.record(z.string(), z.unknown()).default({}),
  score: z.number().nullable().optional(),
  passed: z.boolean().default(false),
  latency_ms: z.number().nullable().optional(),
  notes: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
});

export type EvaluationCaseItem = z.infer<typeof evaluationCaseItemSchema>;

export const evaluationRunListResponseSchema = z.object({
  items: z.array(evaluationRunItemSchema).default([]),
  total: z.number().int().min(0).default(0),
  page: z.number().int().min(1).default(1),
  page_size: z.number().int().min(1).default(20),
});

export type EvaluationRunListResponse = z.infer<
  typeof evaluationRunListResponseSchema
>;

export const evaluationRunDetailResponseSchema = z.object({
  run: evaluationRunItemSchema,
  cases: z.array(evaluationCaseItemSchema).default([]),
});

export type EvaluationRunDetailResponse = z.infer<
  typeof evaluationRunDetailResponseSchema
>;

export const evaluationCategoryMetricSchema = z.object({
  category: z.string(),
  total_cases: z.number().int().min(0).default(0),
  passed_cases: z.number().int().min(0).default(0),
  failed_cases: z.number().int().min(0).default(0),
  pass_rate: z.number().nullable().default(null),
  avg_latency_ms: z.number().nullable().optional(),
});

export type EvaluationCategoryMetric = z.infer<
  typeof evaluationCategoryMetricSchema
>;

export const evaluationTrendPointSchema = z.object({
  run_id: z.string(),
  suite_name: z.string(),
  created_at: z.string().nullable().optional(),
  value: z.number().nullable().default(null),
  pass_rate: z.number().nullable().optional(),
  telemetry_available: z.boolean().default(false),
});

export type EvaluationTrendPoint = z.infer<typeof evaluationTrendPointSchema>;

export const evaluationFailureBucketSchema = z.object({
  category: z.string(),
  reason: z.string(),
  count: z.number().int().min(0).default(0),
});

export type EvaluationFailureBucket = z.infer<
  typeof evaluationFailureBucketSchema
>;

export const evaluationSummaryResponseSchema = z.object({
  total_runs: z.number().int().min(0).default(0),
  overall_success_rate: z.number().nullable().default(null),
  avg_latency_ms: z.number().nullable().default(null),
  total_estimated_cost_usd: z.number().nullable().default(null),
  telemetry_available: z.boolean().default(false),
  category_metrics: z.array(evaluationCategoryMetricSchema).default([]),
  latency_trends: z.array(evaluationTrendPointSchema).default([]),
  cost_trends: z.array(evaluationTrendPointSchema).default([]),
  failure_breakdown: z.array(evaluationFailureBucketSchema).default([]),
  recent_runs: z.array(evaluationRunItemSchema).default([]),
});

export type EvaluationSummaryResponse = z.infer<
  typeof evaluationSummaryResponseSchema
>;

export const observabilityToolCallItemSchema = z.object({
  id: z.string(),
  tool_name: z.string(),
  status: z.string(),
  requires_approval: z.boolean().default(false),
  approval_request_id: z.string().nullable().optional(),
  duration_ms: z.number().nullable().optional(),
  tool_input: z.record(z.string(), z.unknown()).default({}),
  tool_output: z.record(z.string(), z.unknown()).default({}),
  created_at: z.string().nullable().optional(),
});

export type ObservabilityToolCallItem = z.infer<
  typeof observabilityToolCallItemSchema
>;

export const observabilityRunItemSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  user_id: z.string().nullable().optional(),
  workflow_name: z.string().default("recruitment_agent"),
  status: z.string(),
  input_summary: z.string().nullable().optional(),
  output_summary: z.string().nullable().optional(),
  latency_ms: z.number().nullable().optional(),
  token_usage: z.record(z.string(), z.unknown()).default({}),
  estimated_cost_usd: z.number().nullable().optional(),
  error_message: z.string().nullable().optional(),
  tool_calls: z.array(observabilityToolCallItemSchema).default([]),
  created_at: z.string().nullable().optional(),
});

export type ObservabilityRunItem = z.infer<typeof observabilityRunItemSchema>;

export const observabilityListResponseSchema = z.object({
  items: z.array(observabilityRunItemSchema).default([]),
  total: z.number().int().min(0).default(0),
  page: z.number().int().min(1).default(1),
  page_size: z.number().int().min(1).default(20),
  telemetry_available: z.boolean().default(false),
});

export type ObservabilityListResponse = z.infer<
  typeof observabilityListResponseSchema
>;

export const phase8QueryKeys = {
  summary: (orgId: string | undefined) =>
    ["evaluations", "summary", orgId ?? "none"] as const,
  runs: (orgId: string | undefined, page: number) =>
    ["evaluations", "runs", orgId ?? "none", page] as const,
  runDetail: (orgId: string | undefined, runId: string) =>
    ["evaluations", "run", orgId ?? "none", runId] as const,
  observability: (
    orgId: string | undefined,
    page: number,
    status: string,
    workflow: string
  ) =>
    ["evaluations", "observability", orgId ?? "none", page, status, workflow] as const,
};

export function listEvaluationRuns(
  params: { page?: number; pageSize?: number } = {},
  options: AuthScopeOptions = {}
): Promise<EvaluationRunListResponse> {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("page_size", String(params.pageSize));
  const query = qs.toString();
  return apiRequest(
    query ? `/api/v1/evaluations/runs?${query}` : "/api/v1/evaluations/runs",
    {
      schema: evaluationRunListResponseSchema,
      organizationId: options.organizationId,
      accessToken: options.accessToken,
      signal: options.signal,
    }
  );
}

export function getEvaluationRunDetail(
  runId: string,
  options: AuthScopeOptions = {}
): Promise<EvaluationRunDetailResponse> {
  return apiRequest(`/api/v1/evaluations/runs/${encodeURIComponent(runId)}`, {
    schema: evaluationRunDetailResponseSchema,
    organizationId: options.organizationId,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

export function getEvaluationSummary(
  options: AuthScopeOptions = {}
): Promise<EvaluationSummaryResponse> {
  return apiRequest("/api/v1/evaluations/summary", {
    schema: evaluationSummaryResponseSchema,
    organizationId: options.organizationId,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

export function listAgentObservability(
  params: {
    page?: number;
    pageSize?: number;
    status?: string;
    workflowName?: string;
  } = {},
  options: AuthScopeOptions = {}
): Promise<ObservabilityListResponse> {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("page_size", String(params.pageSize));
  if (params.status && params.status !== "all") qs.set("status", params.status);
  if (params.workflowName) qs.set("workflow_name", params.workflowName);
  const query = qs.toString();
  return apiRequest(
    query
      ? `/api/v1/evaluations/observability?${query}`
      : "/api/v1/evaluations/observability",
    {
      schema: observabilityListResponseSchema,
      organizationId: options.organizationId,
      accessToken: options.accessToken,
      signal: options.signal,
    }
  );
}

export function triggerEvaluationRun(
  suiteName: EvaluationSuiteName = "safety_and_governance_baseline",
  options: AuthScopeOptions = {}
): Promise<EvaluationRunDetailResponse> {
  return apiRequest("/api/v1/evaluations/runs", {
    method: "POST",
    body: { suite_name: suiteName },
    schema: evaluationRunDetailResponseSchema,
    organizationId: options.organizationId,
    accessToken: options.accessToken,
  });
}

export function formatCategoryLabel(category: string): string {
  return category
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Normalizes ratios (0..1) or percentages (0..100) honestly; returns "—" for null.
 */
export function formatPassRatePercent(
  value: number | null | undefined
): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }
  return `${Math.round(value * 10) / 10}%`;
}

export function toPercentBarWidth(value: number | null | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

export function formatLatencyMs(ms: number | null | undefined): string {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return "—";
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${Math.round(ms)} ms`;
}

/**
 * Never renders fake "$0.00" when cost telemetry is unavailable/null.
 */
export function formatEstimatedCostUsd(
  cost: number | null | undefined,
  telemetryAvailable?: boolean
): string {
  if (
    telemetryAvailable === false ||
    typeof cost !== "number" ||
    !Number.isFinite(cost)
  ) {
    return "Unavailable (offline)";
  }
  if (cost === 0) return "$0.0000";
  if (cost < 0.01) return `$${cost.toFixed(6)}`;
  return `$${cost.toFixed(4)}`;
}
