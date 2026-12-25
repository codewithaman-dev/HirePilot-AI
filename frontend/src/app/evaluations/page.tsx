"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Clock,
  DollarSign,
  Eye,
  Loader2,
  Play,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

import {
  CategoryPerformanceBars,
  CostTrendChart,
  FailureBreakdownList,
  LatencyTrendChart,
} from "@/components/evaluations/eval-charts";
import { DataTableShell } from "@/components/shared/data-table-shell";
import { MobileCardList } from "@/components/shared/mobile-card-list";
import { AppShell } from "@/components/layout/app-shell";

const EvalRunDetailSheet = dynamic(
  () =>
    import("@/components/evaluations/eval-run-detail-sheet").then(
      (mod) => mod.EvalRunDetailSheet
    ),
  { ssr: false }
);
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  hasWorkspacePermission,
  useWorkspace,
} from "@/hooks/use-workspace";
import { ApiError } from "@/lib/api";
import { formatDateInTimezone } from "@/lib/approvals-api";
import {
  EVALUATION_SUITE_OPTIONS,
  formatCategoryLabel,
  formatEstimatedCostUsd,
  formatLatencyMs,
  formatPassRatePercent,
  getEvaluationRunDetail,
  getEvaluationSummary,
  listAgentObservability,
  listEvaluationRuns,
  phase8QueryKeys,
  triggerEvaluationRun,
  type EvaluationSuiteName,
} from "@/lib/evaluations-api";

export default function EvaluationsPage() {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();

  const accessToken = workspace.session?.access_token;
  const organizationId = workspace.profile?.organization_id;
  const isReady =
    workspace.configured && Boolean(accessToken) && Boolean(organizationId);
  const role = workspace.profile?.role;

  const canRunEvals =
    hasWorkspacePermission(workspace.profile, "evaluations", "write") ||
    role === "owner" ||
    role === "admin";

  const [activeTab, setActiveTab] = useState<
    "overview" | "runs" | "observability"
  >("overview");
  const [selectedSuite, setSelectedSuite] =
    useState<EvaluationSuiteName>("phase8_full_suite");
  const [runningSuite, setRunningSuite] = useState(false);

  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const [obsStatusFilter, setObsStatusFilter] = useState("all");

  const summaryQuery = useQuery({
    queryKey: phase8QueryKeys.summary(organizationId),
    queryFn: ({ signal }) =>
      getEvaluationSummary({ organizationId, accessToken, signal }),
    enabled: isReady,
    staleTime: 15_000,
  });

  const runsQuery = useQuery({
    queryKey: phase8QueryKeys.runs(organizationId, 1),
    queryFn: ({ signal }) =>
      listEvaluationRuns(
        { page: 1, pageSize: 30 },
        { organizationId, accessToken, signal }
      ),
    enabled: isReady && activeTab === "runs",
    staleTime: 15_000,
  });

  const observabilityQuery = useQuery({
    queryKey: phase8QueryKeys.observability(
      organizationId,
      1,
      obsStatusFilter,
      ""
    ),
    queryFn: ({ signal }) =>
      listAgentObservability(
        { page: 1, pageSize: 30, status: obsStatusFilter },
        { organizationId, accessToken, signal }
      ),
    enabled: isReady && activeTab === "observability",
    staleTime: 15_000,
  });

  const detailQuery = useQuery({
    queryKey: phase8QueryKeys.runDetail(
      organizationId,
      selectedRunId ?? "none"
    ),
    queryFn: ({ signal }) =>
      getEvaluationRunDetail(selectedRunId!, {
        organizationId,
        accessToken,
        signal,
      }),
    enabled: isReady && detailOpen && Boolean(selectedRunId),
  });

  const handleTriggerRun = async () => {
    if (!canRunEvals || runningSuite) return;
    setRunningSuite(true);
    try {
      const result = await triggerEvaluationRun(selectedSuite, {
        organizationId,
        accessToken,
      });
      toast.success(
        `Completed ${result.run.passed_cases}/${result.run.total_cases} cases (${formatPassRatePercent(result.run.pass_rate)}).`
      );
      await queryClient.invalidateQueries({
        queryKey: ["evaluations"],
      });
      setSelectedRunId(result.run.id);
      setDetailOpen(true);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Unable to execute evaluation suite."
      );
    } finally {
      setRunningSuite(false);
    }
  };

  const openRunDetail = (runId: string) => {
    setSelectedRunId(runId);
    setDetailOpen(true);
  };

  const summary = summaryQuery.data;
  const runs = runsQuery.data?.items ?? summary?.recent_runs ?? [];
  const obsItems = observabilityQuery.data?.items ?? [];

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex size-8 items-center justify-center rounded-lg bg-hp-accent-soft text-hp-accent-text">
                <BarChart3 className="size-4" aria-hidden="true" />
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-foreground">
                Evaluations & Monitoring
              </h1>
              {summary && !summary.telemetry_available ? (
                <Badge
                  variant="outline"
                  className="border-amber-200 bg-amber-50 text-xs text-amber-800"
                >
                  Offline telemetry
                </Badge>
              ) : null}
            </div>
            <p className="text-sm text-muted-foreground">
              Track real evaluation suite runs, category pass rates, measured
              latency, and redacted agent observability logs.
            </p>
          </div>

          {canRunEvals ? (
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={selectedSuite}
                onValueChange={(val) =>
                  setSelectedSuite(val as EvaluationSuiteName)
                }
              >
                <SelectTrigger
                  aria-label="Select evaluation suite"
                  className="h-10 md:h-9 w-full sm:w-[230px] bg-card text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EVALUATION_SUITE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="sm"
                disabled={!isReady || runningSuite}
                onClick={() => void handleTriggerRun()}
                className="h-9 bg-hp-accent text-white hover:bg-hp-accent-hover"
              >
                {runningSuite ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="size-3.5" aria-hidden="true" />
                )}
                Run evaluation
              </Button>
            </div>
          ) : (
            <Badge
              variant="outline"
              className="border-border bg-background text-xs text-muted-foreground"
            >
              Read-only role (admin/owner required to run)
            </Badge>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Total evaluation runs</span>
              <BarChart3 className="size-4 text-hp-accent-text" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-foreground tabular-nums">
              {summaryQuery.isLoading ? "…" : (summary?.total_runs ?? 0)}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Overall success rate</span>
              <ShieldCheck className="size-4 text-hp-teal" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-foreground tabular-nums">
              {summaryQuery.isLoading
                ? "…"
                : formatPassRatePercent(summary?.overall_success_rate)}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Avg latency</span>
              <Clock className="size-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-foreground tabular-nums">
              {summaryQuery.isLoading
                ? "…"
                : formatLatencyMs(summary?.avg_latency_ms)}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Est. API cost</span>
              <DollarSign className="size-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-base font-semibold leading-8 text-foreground tabular-nums">
              {summaryQuery.isLoading
                ? "…"
                : formatEstimatedCostUsd(
                    summary?.total_estimated_cost_usd,
                    summary?.telemetry_available
                  )}
            </p>
          </div>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(val) =>
            setActiveTab(
              val === "runs" || val === "observability" ? val : "overview"
            )
          }
        >
          <TabsList className="h-auto flex-wrap">
            <TabsTrigger value="overview" className="text-xs">
              Overview & Trends
            </TabsTrigger>
            <TabsTrigger value="runs" className="text-xs">
              Evaluation Runs
            </TabsTrigger>
            <TabsTrigger value="observability" className="text-xs">
              Agent Observability
            </TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="mt-4 space-y-4">
            {summaryQuery.isLoading ? (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Skeleton className="h-56 rounded-xl" />
                <Skeleton className="h-56 rounded-xl" />
              </div>
            ) : summaryQuery.isError ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"
              >
                <p className="font-semibold">Unable to load evaluation summary</p>
                <p className="mt-1 text-xs text-red-700">
                  {summaryQuery.error instanceof ApiError
                    ? summaryQuery.error.message
                    : "Please try again."}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void summaryQuery.refetch()}
                  className="mt-3 border-red-200 bg-card text-red-700 hover:bg-red-100"
                >
                  Retry
                </Button>
              </div>
            ) : (summary?.total_runs ?? 0) === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
                <BarChart3
                  className="mx-auto size-8 text-muted-foreground"
                  aria-hidden="true"
                />
                <h2 className="mt-3 text-sm font-semibold text-foreground">
                  No evaluation runs yet
                </h2>
                <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                  {canRunEvals
                    ? "Run the 54-case Phase 8 suite to measure real category pass rates, latency, and failure diagnostics across this workspace."
                    : "An owner or admin needs to execute the first evaluation suite."}
                </p>
                {canRunEvals ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={runningSuite}
                    onClick={() => void handleTriggerRun()}
                    className="mt-4 bg-hp-accent text-white hover:bg-hp-accent-hover"
                  >
                    <Play className="size-3.5" aria-hidden="true" />
                    Run first evaluation
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="space-y-4">
                <CategoryPerformanceBars
                  metrics={summary?.category_metrics ?? []}
                />
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <LatencyTrendChart points={summary?.latency_trends ?? []} />
                  <CostTrendChart
                    points={summary?.cost_trends ?? []}
                    telemetryAvailable={Boolean(summary?.telemetry_available)}
                  />
                </div>
                <FailureBreakdownList
                  failures={summary?.failure_breakdown ?? []}
                />
              </div>
            )}
          </TabsContent>

          <TabsContent value="runs" className="mt-4">
            {runsQuery.isLoading ? (
              <Skeleton className="h-64 rounded-xl" />
            ) : runs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center text-xs text-muted-foreground">
                No evaluation runs persisted yet.
              </div>
            ) : (
              <DataTableShell
                table={
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-background">
                        <TableHead>Suite</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Passed</TableHead>
                        <TableHead>Latency</TableHead>
                        <TableHead>Est. cost</TableHead>
                        <TableHead>Executed</TableHead>
                        <TableHead className="text-right">Details</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {runs.map((run) => (
                        <TableRow
                          key={run.id}
                          className="cursor-pointer hover:bg-background"
                          onClick={() => openRunDetail(run.id)}
                        >
                          <TableCell className="text-xs">
                            <p className="font-medium text-foreground">
                              {formatCategoryLabel(run.suite_name)}
                            </p>
                            <p className="font-mono text-xs text-muted-foreground">
                              {run.model_name}
                            </p>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                run.status === "failed" ? "destructive" : "teal"
                              }
                            >
                              {run.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs tabular-nums">
                            {run.passed_cases}/{run.total_cases} (
                            {formatPassRatePercent(run.pass_rate)})
                          </TableCell>
                          <TableCell className="font-mono text-xs tabular-nums">
                            {formatLatencyMs(run.latency_ms)}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatEstimatedCostUsd(
                              run.estimated_cost_usd,
                              run.telemetry_available
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatDateInTimezone(run.created_at, "UTC")}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={(event) => {
                                event.stopPropagation();
                                openRunDetail(run.id);
                              }}
                              className="h-9 md:h-7 text-xs"
                            >
                              <Eye className="size-3.5" aria-hidden="true" />
                              Inspect
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                }
                mobileCards={
                  <MobileCardList
                    items={runs}
                    keyExtractor={(run) => run.id}
                    renderItem={(run) => (
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground">
                              {formatCategoryLabel(run.suite_name)}
                            </p>
                            <p className="font-mono text-xs text-muted-foreground truncate">
                              {run.model_name}
                            </p>
                          </div>
                          <Badge
                            variant={
                              run.status === "failed" ? "destructive" : "teal"
                            }
                          >
                            {run.status}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
                          <span>
                            {run.passed_cases}/{run.total_cases} (
                            {formatPassRatePercent(run.pass_rate)})
                          </span>
                          <span className="font-mono">
                            {formatLatencyMs(run.latency_ms)}
                          </span>
                          <span>{formatDateInTimezone(run.created_at, "UTC")}</span>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openRunDetail(run.id)}
                          className="w-full"
                        >
                          <Eye className="size-3.5" aria-hidden="true" />
                          Inspect run
                        </Button>
                      </div>
                    )}
                  />
                }
              />
            )}
          </TabsContent>

          <TabsContent value="observability" className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Activity className="size-4 text-hp-accent-text" aria-hidden="true" />
                <span>
                  Redacted agent execution logs scoped to this organization.
                </span>
              </div>
              <Select
                value={obsStatusFilter}
                onValueChange={setObsStatusFilter}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Filter observability runs by status"
                  className="h-9 md:h-8 w-full sm:w-[150px] bg-card text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                  <SelectItem value="awaiting_approval">
                    Awaiting approval
                  </SelectItem>
                  <SelectItem value="failed">Failed</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {observabilityQuery.isLoading ? (
              <Skeleton className="h-64 rounded-xl" />
            ) : obsItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center text-xs text-muted-foreground">
                No agent runs recorded yet. Use the AI Recruiter Assistant to
                generate observability logs.
              </div>
            ) : (
              <DataTableShell
                table={
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-background">
                        <TableHead>Workflow &amp; Run ID</TableHead>
                        <TableHead>Tools</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Duration</TableHead>
                        <TableHead>Telemetry</TableHead>
                        <TableHead>Error</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {obsItems.map((item) => (
                        <TableRow key={item.id}>
                          <TableCell className="text-xs">
                            <p className="font-medium text-foreground">
                              {formatCategoryLabel(item.workflow_name)}
                            </p>
                            <p className="font-mono text-xs text-muted-foreground">
                              {item.id.slice(0, 8)}
                            </p>
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="flex max-w-[240px] flex-wrap gap-1">
                              {item.tool_calls.length === 0 ? (
                                <span className="text-muted-foreground">—</span>
                              ) : (
                                item.tool_calls.map((tc) => (
                                  <Badge
                                    key={tc.id}
                                    variant="outline"
                                    className="font-mono text-xs"
                                  >
                                    {tc.tool_name}
                                  </Badge>
                                ))
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                item.status === "failed"
                                  ? "destructive"
                                  : item.status === "awaiting_approval"
                                    ? "warning"
                                    : "teal"
                              }
                            >
                              {item.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs tabular-nums">
                            {formatLatencyMs(item.latency_ms)}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatEstimatedCostUsd(
                              item.estimated_cost_usd,
                              observabilityQuery.data?.telemetry_available
                            )}
                          </TableCell>
                          <TableCell className="max-w-[220px] truncate text-xs text-hp-error-text">
                            {item.error_message || "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                }
                mobileCards={
                  <MobileCardList
                    items={obsItems}
                    keyExtractor={(item) => item.id}
                    renderItem={(item) => (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground">
                              {formatCategoryLabel(item.workflow_name)}
                            </p>
                            <p className="font-mono text-xs text-muted-foreground">
                              {item.id.slice(0, 8)}
                            </p>
                          </div>
                          <Badge
                            variant={
                              item.status === "failed"
                                ? "destructive"
                                : item.status === "awaiting_approval"
                                  ? "warning"
                                  : "teal"
                            }
                          >
                            {item.status}
                          </Badge>
                        </div>
                        {item.tool_calls.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {item.tool_calls.map((tc) => (
                              <Badge
                                key={tc.id}
                                variant="outline"
                                className="font-mono text-xs"
                              >
                                {tc.tool_name}
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
                          <span className="font-mono">
                            {formatLatencyMs(item.latency_ms)}
                          </span>
                          <span>
                            {formatEstimatedCostUsd(
                              item.estimated_cost_usd,
                              observabilityQuery.data?.telemetry_available
                            )}
                          </span>
                        </div>
                        {item.error_message ? (
                          <p className="text-xs text-hp-error-text break-words">
                            {item.error_message}
                          </p>
                        ) : null}
                      </div>
                    )}
                  />
                }
              />
            )}
          </TabsContent>
        </Tabs>
      </div>

      <EvalRunDetailSheet
        open={detailOpen}
        onOpenChange={setDetailOpen}
        detail={detailQuery.data ?? null}
        loading={detailQuery.isFetching}
      />
    </AppShell>
  );
}
