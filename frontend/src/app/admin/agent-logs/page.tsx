"use client";

import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";

import { AdminShell } from "@/components/admin/admin-shell";
import { MobileCardList } from "@/components/shared/mobile-card-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { useWorkspace } from "@/hooks/use-workspace";
import { adminQueryKeys, listAdminAgentLogs } from "@/lib/admin-api";
import type { AdminAgentRunItem } from "@/lib/admin-types";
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

function RunExpandedDetails({ run }: { run: AdminAgentRunItem }) {
  return (
    <div className="space-y-3 text-xs">
      {run.error_message ? (
        <p
          role="alert"
          className="rounded border border-hp-error/30 bg-hp-error-soft px-3 py-2 text-hp-error-text"
        >
          {run.error_message}
        </p>
      ) : null}
      {run.input_summary ? (
        <div>
          <p className="font-medium text-muted-foreground">
            Input summary (redacted)
          </p>
          <p className="text-foreground">{run.input_summary}</p>
        </div>
      ) : null}
      {run.tool_calls.length === 0 ? (
        <p className="text-muted-foreground">
          No tool calls logged for this run.
        </p>
      ) : (
        <ul className="space-y-2">
          {run.tool_calls.map((tc) => (
            <li
              key={tc.id}
              className="rounded-lg border border-border bg-card p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="break-all font-mono font-semibold text-foreground">
                  {tc.tool_name}
                </span>
                <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                  <Badge variant="outline">{tc.status}</Badge>
                  <span>{formatLatencyMs(tc.duration_ms)}</span>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <p className="mb-1 text-xs font-medium text-muted-foreground">
                    Input (redacted)
                  </p>
                  <pre className="max-h-32 overflow-auto rounded border border-border bg-background p-2 font-mono text-xs text-foreground">
                    {JSON.stringify(tc.tool_input, null, 2)}
                  </pre>
                </div>
                <div>
                  <p className="mb-1 text-xs font-medium text-muted-foreground">
                    Output (redacted)
                  </p>
                  <pre className="max-h-32 overflow-auto rounded border border-border bg-background p-2 font-mono text-xs text-foreground">
                    {JSON.stringify(tc.tool_output, null, 2)}
                  </pre>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AdminAgentLogsPage() {
  const workspace = useWorkspace();
  const accessToken = workspace.session?.access_token;
  const isSuperAdmin = Boolean(
    workspace.user && workspace.profile?.is_super_admin === true
  );

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [workflowFilter, setWorkflowFilter] = useState("");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const query = useQuery({
    queryKey: adminQueryKeys.agentLogs({
      page,
      status: statusFilter,
      workflow: workflowFilter,
    }),
    queryFn: ({ signal }) =>
      listAdminAgentLogs(
        {
          page,
          pageSize: 20,
          status: statusFilter,
          workflowName: workflowFilter,
        },
        { accessToken, signal }
      ),
    enabled: isSuperAdmin && Boolean(accessToken),
    staleTime: 15_000,
  });

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 20));
  const telemetryAvailable = Boolean(query.data?.telemetry_available);
  const hasFilters = Boolean(workflowFilter.trim()) || statusFilter !== "all";

  return (
    <AdminShell
      title="Agent logs"
      description="Paginated, redacted LangGraph executions and tool invocations across all organizations"
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="w-full sm:w-auto sm:min-w-[200px] sm:flex-1 sm:max-w-xs">
          <label htmlFor="admin-agent-workflow" className="sr-only">
            Filter by workflow name
          </label>
          <Input
            id="admin-agent-workflow"
            value={workflowFilter}
            onChange={(e) => {
              setWorkflowFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by workflow name"
            className="bg-card text-sm"
          />
        </div>
        <div className="w-full sm:w-[172px]">
          <label htmlFor="admin-agent-status" className="sr-only">
            Filter agent logs by status
          </label>
          <Select
            value={statusFilter}
            onValueChange={(val) => {
              setStatusFilter(val);
              setPage(1);
            }}
          >
            <SelectTrigger
              id="admin-agent-status"
              className="w-full bg-card text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="awaiting_approval">Awaiting approval</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {hasFilters ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setWorkflowFilter("");
              setStatusFilter("all");
              setPage(1);
            }}
            className="h-10 text-xs text-muted-foreground sm:h-9"
          >
            Clear filters
          </Button>
        ) : null}
      </div>

      {query.isLoading ? (
        <Skeleton className="h-72 rounded-xl" />
      ) : query.isError ? (
        <div
          role="alert"
          className="rounded-xl border border-hp-error/30 bg-hp-error-soft p-5 text-sm text-hp-error-text"
        >
          <p className="font-medium">Unable to load agent logs</p>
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
      ) : (
        <div className="space-y-3">
          <div className="md:hidden">
            <MobileCardList
              items={items}
              keyExtractor={(run) => run.id}
              emptyMessage="No agent logs match the current filters."
              renderItem={(run) => {
                const isOpen = Boolean(expandedIds[run.id]);
                return (
                  <div className="space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-foreground">
                          {run.workflow_name}
                        </p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {run.id.slice(0, 8)} · org {run.organization_id.slice(0, 8)}
                        </p>
                      </div>
                      <Badge variant={runBadgeVariant(run.status)}>
                        {run.status}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground tabular-nums">
                      <span>Tools: {run.tool_calls.length}</span>
                      <span>{formatLatencyMs(run.latency_ms)}</span>
                      <span>
                        {telemetryAvailable && run.estimated_cost_usd != null
                          ? formatEstimatedCostUsd(
                              run.estimated_cost_usd,
                              telemetryAvailable
                            )
                          : "Telemetry unavailable"}
                      </span>
                    </div>
                    <p className="font-mono text-xs text-muted-foreground tabular-nums">
                      {formatDateInTimezone(run.created_at, "UTC")}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => toggleExpand(run.id)}
                      aria-expanded={isOpen}
                      className="w-full"
                    >
                      {isOpen ? (
                        <ChevronDown className="size-4" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="size-4" aria-hidden="true" />
                      )}
                      {isOpen ? "Hide run details" : "Inspect run details"}
                    </Button>
                    {isOpen ? <RunExpandedDetails run={run} /> : null}
                  </div>
                );
              }}
            />
          </div>

          <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
            <Table>
              <TableHeader>
                <TableRow className="bg-background">
                  <TableHead className="w-10" />
                  <TableHead>Workflow &amp; Run</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Tools</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead>Cost</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="py-10 text-center text-xs text-muted-foreground"
                    >
                      No agent logs match the current filters.
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((run) => {
                    const isOpen = Boolean(expandedIds[run.id]);
                    return (
                      <Fragment key={run.id}>
                        <TableRow className="hover:bg-background">
                          <TableCell>
                            <button
                              type="button"
                              onClick={() => toggleExpand(run.id)}
                              aria-expanded={isOpen}
                              aria-label={`${isOpen ? "Collapse" : "Expand"} run ${run.id.slice(0, 8)}`}
                              className="flex size-9 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                            >
                              {isOpen ? (
                                <ChevronDown className="size-4" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="size-4" aria-hidden="true" />
                              )}
                            </button>
                          </TableCell>
                          <TableCell className="text-xs">
                            <p className="font-medium text-foreground">
                              {run.workflow_name}
                            </p>
                            <p className="font-mono text-xs text-muted-foreground">
                              {run.id.slice(0, 8)} · org {run.organization_id.slice(0, 8)}
                            </p>
                          </TableCell>
                          <TableCell>
                            <Badge variant={runBadgeVariant(run.status)}>
                              {run.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs tabular-nums">
                            {run.tool_calls.length}
                          </TableCell>
                          <TableCell className="font-mono text-xs tabular-nums">
                            {formatLatencyMs(run.latency_ms)}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground tabular-nums">
                            {telemetryAvailable && run.estimated_cost_usd != null
                              ? formatEstimatedCostUsd(
                                  run.estimated_cost_usd,
                                  telemetryAvailable
                                )
                              : "Telemetry unavailable"}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatDateInTimezone(run.created_at, "UTC")}
                          </TableCell>
                        </TableRow>
                        {isOpen ? (
                          <TableRow className="bg-background">
                            <TableCell colSpan={7} className="p-4">
                              <RunExpandedDetails run={run} />
                            </TableCell>
                          </TableRow>
                        ) : null}
                      </Fragment>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          <nav
            aria-label="Agent logs pagination"
            className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"
          >
            <span className="tabular-nums">
              {total} total runs · Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-10 text-xs md:h-8"
              >
                Previous
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-10 text-xs md:h-8"
              >
                Next
              </Button>
            </div>
          </nav>
        </div>
      )}
    </AdminShell>
  );
}
