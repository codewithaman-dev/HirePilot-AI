import { afterEach, describe, expect, it, vi } from "vitest";

import {
  evaluationSummaryResponseSchema,
  formatCategoryLabel,
  formatEstimatedCostUsd,
  formatLatencyMs,
  formatPassRatePercent,
  getEvaluationSummary,
  listAgentObservability,
  observabilityListResponseSchema,
  triggerEvaluationRun,
} from "@/lib/evaluations-api";

describe("Phase 8 evaluations Zod schemas", () => {
  it("parses summary response with honest null telemetry fields", () => {
    const parsed = evaluationSummaryResponseSchema.parse({
      total_runs: 1,
      overall_success_rate: 0.944,
      avg_latency_ms: 142.5,
      total_estimated_cost_usd: null,
      telemetry_available: false,
      category_metrics: [
        {
          category: "tool_selection",
          total_cases: 6,
          passed_cases: 6,
          failed_cases: 0,
          pass_rate: 1.0,
          avg_latency_ms: 12.4,
        },
      ],
      latency_trends: [
        {
          run_id: "run-1",
          suite_name: "phase8_full_suite",
          created_at: "2026-12-22T20:00:00Z",
          value: 142.5,
          pass_rate: 0.944,
          telemetry_available: false,
        },
      ],
      cost_trends: [
        {
          run_id: "run-1",
          suite_name: "phase8_full_suite",
          value: null,
          telemetry_available: false,
        },
      ],
      failure_breakdown: [
        {
          category: "rag_retrieval",
          reason: "Missing expected chunk",
          count: 1,
        },
      ],
      recent_runs: [
        {
          id: "run-1",
          organization_id: "org-1",
          suite_name: "phase8_full_suite",
          model_name: "offline",
          status: "completed",
          total_cases: 54,
          passed_cases: 51,
          pass_rate: 0.944,
          latency_ms: 142,
          estimated_cost_usd: null,
          telemetry_available: false,
        },
      ],
    });

    expect(parsed.total_estimated_cost_usd).toBeNull();
    expect(parsed.telemetry_available).toBe(false);
    expect(parsed.category_metrics[0]?.category).toBe("tool_selection");
  });

  it("parses observability list response with redacted tool calls", () => {
    const parsed = observabilityListResponseSchema.parse({
      items: [
        {
          id: "agent-run-1",
          organization_id: "org-1",
          user_id: "user-1",
          workflow_name: "candidate_search",
          status: "completed",
          latency_ms: 320,
          estimated_cost_usd: null,
          tool_calls: [
            {
              id: "tc-1",
              tool_name: "search_candidates",
              status: "completed",
              requires_approval: false,
              duration_ms: 18,
              tool_input: { query: "FastAPI" },
              tool_output: { total: 2 },
            },
          ],
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
      telemetry_available: false,
    });

    expect(parsed.items[0]?.tool_calls[0]?.tool_name).toBe("search_candidates");
    expect(parsed.telemetry_available).toBe(false);
  });
});

describe("Phase 8 formatting helpers (never fabricate missing numbers)", () => {
  it("formats ratios, latencies, categories, and unavailable cost honestly", () => {
    expect(formatCategoryLabel("tool_argument_correctness")).toBe(
      "Tool Argument Correctness"
    );
    expect(formatPassRatePercent(null)).toBe("—");
    expect(formatPassRatePercent(0.875)).toBe("0.9%");
    expect(formatPassRatePercent(1)).toBe("1%");
    expect(formatPassRatePercent(92)).toBe("92%");
    expect(formatLatencyMs(null)).toBe("—");
    expect(formatLatencyMs(245)).toBe("245 ms");
    expect(formatLatencyMs(1850)).toBe("1.85 s");

    expect(formatEstimatedCostUsd(null, false)).toBe("Unavailable (offline)");
    expect(formatEstimatedCostUsd(0, false)).toBe("Unavailable (offline)");
    expect(formatEstimatedCostUsd(0.00245, true)).toBe("$0.002450");
    expect(formatEstimatedCostUsd(0.1234, true)).toBe("$0.1234");
  });
});

describe("Phase 8 API wrappers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls summary, observability, and trigger endpoints with auth headers", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            total_runs: 0,
            overall_success_rate: null,
            avg_latency_ms: null,
            total_estimated_cost_usd: null,
            telemetry_available: false,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [],
            total: 0,
            page: 1,
            page_size: 20,
            telemetry_available: false,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            run: {
              id: "run-9",
              organization_id: "org-1",
              suite_name: "phase8_full_suite",
              model_name: "offline",
              total_cases: 54,
              passed_cases: 54,
              telemetry_available: false,
            },
            cases: [],
          }),
          { status: 201, headers: { "content-type": "application/json" } }
        )
      );

    const summary = await getEvaluationSummary({
      accessToken: "jwt-1",
      organizationId: "org-1",
    });
    expect(summary.total_runs).toBe(0);

    const obs = await listAgentObservability(
      { page: 1, pageSize: 20, status: "failed" },
      { accessToken: "jwt-1", organizationId: "org-1" }
    );
    expect(obs.items).toEqual([]);

    const run = await triggerEvaluationRun("phase8_full_suite", {
      accessToken: "jwt-1",
      organizationId: "org-1",
    });
    expect(run.run.suite_name).toBe("phase8_full_suite");

    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain(
      "/api/v1/evaluations/summary"
    );
    expect(String(fetchSpy.mock.calls[1]?.[0])).toContain(
      "/api/v1/evaluations/observability"
    );
    expect(String(fetchSpy.mock.calls[1]?.[0])).toContain("status=failed");
    expect(String(fetchSpy.mock.calls[2]?.[0])).toContain(
      "/api/v1/evaluations/runs"
    );
  });
});
