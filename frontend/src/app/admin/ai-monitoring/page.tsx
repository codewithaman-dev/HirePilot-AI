"use client";

import { useQuery } from "@tanstack/react-query";

import { AdminBarListChart } from "@/components/admin/admin-charts";
import { AdminShell } from "@/components/admin/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useWorkspace } from "@/hooks/use-workspace";
import {
  adminQueryKeys,
  formatTokenCount,
  getAdminAiMonitoring,
} from "@/lib/admin-api";
import { ApiError } from "@/lib/api";
import { formatDateInTimezone } from "@/lib/approvals-api";
import {
  formatEstimatedCostUsd,
  formatLatencyMs,
} from "@/lib/evaluations-api";

export default function AdminAiMonitoringPage() {
  const workspace = useWorkspace();
  const accessToken = workspace.session?.access_token;
  const isSuperAdmin = Boolean(
    workspace.user && workspace.profile?.is_super_admin === true
  );

  const query = useQuery({
    queryKey: adminQueryKeys.aiMonitoring(),
    queryFn: ({ signal }) => getAdminAiMonitoring({ accessToken, signal }),
    enabled: isSuperAdmin && Boolean(accessToken),
    staleTime: 15_000,
  });

  const data = query.data;
  const tokensAvailable = Boolean(
    data?.telemetry_available &&
      (data.total_input_tokens != null || data.total_output_tokens != null)
  );
  const costAvailable = Boolean(
    data?.telemetry_available && data.total_estimated_cost_usd != null
  );

  return (
    <AdminShell
      title="AI monitoring"
      description="Platform-wide LangGraph execution counts, latency, tool frequency, error buckets, and token telemetry"
    >
      {query.isLoading ? (
        <Skeleton className="h-72 rounded-xl" />
      ) : query.isError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"
        >
          <p className="font-medium">Unable to load AI monitoring</p>
          <p className="mt-1 text-xs text-red-700">
            {query.error instanceof ApiError
              ? query.error.message
              : "Please try again"}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void query.refetch()}
            className="mt-3 border-red-200 bg-white text-red-700 hover:bg-red-100"
          >
            Retry
          </Button>
        </div>
      ) : data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <p className="text-xs text-[#667085]">Agent runs</p>
              <p className="mt-2 text-2xl font-medium text-[#101828] tabular-nums">
                {data.total_runs.toLocaleString("en-US")}
              </p>
              <p className="mt-1 text-xs text-[#667085] tabular-nums">
                {data.completed_runs} completed · {data.failed_runs} failed
              </p>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <p className="text-xs text-[#667085]">Average latency</p>
              <p className="mt-2 text-2xl font-medium text-[#101828] tabular-nums">
                {formatLatencyMs(data.avg_latency_ms)}
              </p>
              <p className="mt-1 text-xs text-[#667085]">
                {data.avg_latency_ms == null
                  ? "No latency samples yet"
                  : "Across recorded runs"}
              </p>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <p className="text-xs text-[#667085]">Total tokens</p>
              <p className="mt-2 text-base font-medium leading-8 text-[#101828] tabular-nums">
                {tokensAvailable
                  ? `${formatTokenCount(data.total_input_tokens)} in / ${formatTokenCount(data.total_output_tokens)} out`
                  : "Telemetry unavailable"}
              </p>
              <p className="mt-1 text-xs text-[#667085]">
                {tokensAvailable
                  ? "Collected from provider usage"
                  : "Token metrics not collected"}
              </p>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <p className="text-xs text-[#667085]">Estimated API cost</p>
              <p className="mt-2 text-base font-medium leading-8 text-[#101828] tabular-nums">
                {costAvailable
                  ? formatEstimatedCostUsd(
                      data.total_estimated_cost_usd,
                      data.telemetry_available
                    )
                  : "Telemetry unavailable"}
              </p>
              <p className="mt-1 text-xs text-[#667085]">
                {costAvailable
                  ? "Estimated from collected tokens"
                  : "No fabricated zero estimates"}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <AdminBarListChart
              title="Top tools"
              subtitle="Most frequently invoked agent tools across all organizations"
              items={data.top_tools.map((t) => ({
                label: t.tool_name,
                count: t.count,
                detail: t.failed_count > 0 ? `${t.failed_count} failed` : undefined,
              }))}
              emptyText="No tool invocations recorded yet"
              accentClass="bg-[#14B8A6]"
            />
            <AdminBarListChart
              title="Error breakdown"
              subtitle="Grouped failure categories across agent runs"
              items={data.error_breakdown.map((e) => ({
                label: e.category,
                count: e.count,
              }))}
              emptyText="No agent errors recorded"
              accentClass="bg-red-600"
            />
          </div>

          <section
            aria-label="Recent agent runs"
            className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white"
          >
            <div className="border-b border-[#E2E8F0] px-5 py-3">
              <h2 className="text-sm font-medium text-[#101828]">
                Recent agent runs
              </h2>
            </div>
            <Table>
              <TableHeader>
                <TableRow className="bg-[#F8FAFC]">
                  <TableHead>Workflow</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Latency</TableHead>
                  <TableHead>Tools</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.recent_runs.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="py-8 text-center text-xs text-[#667085]"
                    >
                      No agent runs recorded yet
                    </TableCell>
                  </TableRow>
                ) : (
                  data.recent_runs.map((run) => (
                    <TableRow key={run.id}>
                      <TableCell className="text-xs font-medium text-[#101828]">
                        {run.workflow_name}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            run.status === "failed"
                              ? "border-red-200 bg-red-50 text-[11px] text-red-700"
                              : run.status === "awaiting_approval"
                                ? "border-amber-200 bg-amber-50 text-[11px] text-amber-800"
                                : "border-[#14B8A6]/30 bg-[#14B8A6]/10 text-[11px] text-[#0F766E]"
                          }
                        >
                          {run.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        {formatLatencyMs(run.latency_ms)}
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        {run.tool_calls.length}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-[#667085] tabular-nums">
                        {formatDateInTimezone(run.created_at, "UTC")}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </section>
        </div>
      ) : null}
    </AdminShell>
  );
}
