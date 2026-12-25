"use client";

import { useQuery } from "@tanstack/react-query";

import { AdminBarListChart } from "@/components/admin/admin-charts";
import { AdminShell } from "@/components/admin/admin-shell";
import { MobileCardList } from "@/components/shared/mobile-card-list";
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

function runBadgeVariant(status: string) {
  if (status === "failed") return "destructive" as const;
  if (status === "awaiting_approval") return "warning" as const;
  return "teal" as const;
}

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
          className="rounded-xl border border-hp-error/30 bg-hp-error-soft p-5 text-sm text-hp-error-text"
        >
          <p className="font-medium">Unable to load AI monitoring</p>
          <p className="mt-1 text-xs">
            {query.error instanceof ApiError
              ? query.error.message
              : "Please try again"}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void query.refetch()}
            className="mt-3"
          >
            Retry
          </Button>
        </div>
      ) : data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Agent runs</p>
              <p className="mt-2 text-2xl font-medium text-foreground tabular-nums">
                {data.total_runs.toLocaleString("en-US")}
              </p>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {data.completed_runs} completed · {data.failed_runs} failed
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Average latency</p>
              <p className="mt-2 text-2xl font-medium text-foreground tabular-nums">
                {formatLatencyMs(data.avg_latency_ms)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {data.avg_latency_ms == null
                  ? "No latency samples yet"
                  : "Across recorded runs"}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Total tokens</p>
              <p className="mt-2 text-base font-medium leading-8 text-foreground tabular-nums">
                {tokensAvailable
                  ? `${formatTokenCount(data.total_input_tokens)} in / ${formatTokenCount(data.total_output_tokens)} out`
                  : "Telemetry unavailable"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {tokensAvailable
                  ? "Collected from provider usage"
                  : "Token metrics not collected"}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Estimated API cost</p>
              <p className="mt-2 text-base font-medium leading-8 text-foreground tabular-nums">
                {costAvailable
                  ? formatEstimatedCostUsd(
                      data.total_estimated_cost_usd,
                      data.telemetry_available
                    )
                  : "Telemetry unavailable"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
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
                detail:
                  t.failed_count > 0 ? `${t.failed_count} failed` : undefined,
              }))}
              emptyText="No tool invocations recorded yet"
              accentClass="bg-hp-teal"
            />
            <AdminBarListChart
              title="Error breakdown"
              subtitle="Grouped failure categories across agent runs"
              items={data.error_breakdown.map((e) => ({
                label: e.category,
                count: e.count,
              }))}
              emptyText="No agent errors recorded"
              accentClass="bg-destructive"
            />
          </div>

          <section aria-label="Recent agent runs" className="space-y-3">
            <h2 className="text-sm font-medium text-foreground">
              Recent agent runs
            </h2>

            <div className="md:hidden">
              <MobileCardList
                items={data.recent_runs}
                keyExtractor={(run) => run.id}
                emptyMessage="No agent runs recorded yet"
                renderItem={(run) => (
                  <div className="space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium text-foreground">
                        {run.workflow_name}
                      </p>
                      <Badge variant={runBadgeVariant(run.status)}>
                        {run.status}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground tabular-nums">
                      <span>Latency: {formatLatencyMs(run.latency_ms)}</span>
                      <span>Tools: {run.tool_calls.length}</span>
                      <span className="font-mono">
                        {formatDateInTimezone(run.created_at, "UTC")}
                      </span>
                    </div>
                  </div>
                )}
              />
            </div>

            <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
              <Table>
                <TableHeader>
                  <TableRow className="bg-background">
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
                        className="py-8 text-center text-xs text-muted-foreground"
                      >
                        No agent runs recorded yet
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.recent_runs.map((run) => (
                      <TableRow key={run.id}>
                        <TableCell className="text-xs font-medium text-foreground">
                          {run.workflow_name}
                        </TableCell>
                        <TableCell>
                          <Badge variant={runBadgeVariant(run.status)}>
                            {run.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {formatLatencyMs(run.latency_ms)}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {run.tool_calls.length}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                          {formatDateInTimezone(run.created_at, "UTC")}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </section>
        </div>
      ) : null}
    </AdminShell>
  );
}
