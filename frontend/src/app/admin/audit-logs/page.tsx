"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";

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
import { adminQueryKeys, listAdminAuditLogs } from "@/lib/admin-api";
import { ApiError } from "@/lib/api";
import { formatDateInTimezone } from "@/lib/approvals-api";

export default function AdminAuditLogsPage() {
  const workspace = useWorkspace();
  const accessToken = workspace.session?.access_token;
  const isSuperAdmin = Boolean(
    workspace.user && workspace.profile?.is_super_admin === true
  );

  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState("all");

  const query = useQuery({
    queryKey: adminQueryKeys.auditLogs({
      page,
      action: actionFilter,
      outcome: outcomeFilter,
    }),
    queryFn: ({ signal }) =>
      listAdminAuditLogs(
        {
          page,
          pageSize: 25,
          action: actionFilter,
          outcome: outcomeFilter,
        },
        { accessToken, signal }
      ),
    enabled: isSuperAdmin && Boolean(accessToken),
    staleTime: 15_000,
  });

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 25));
  const hasFilters = Boolean(actionFilter.trim()) || outcomeFilter !== "all";

  return (
    <AdminShell
      title="Audit logs"
      description="Immutable, redacted platform and workspace audit trail"
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative w-full sm:w-auto sm:min-w-[200px] sm:flex-1 sm:max-w-xs">
          <label htmlFor="admin-audit-action" className="sr-only">
            Filter audit logs by action
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="admin-audit-action"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by action"
            className="bg-card pl-9 text-sm"
          />
        </div>
        <div className="w-full sm:w-[152px]">
          <label htmlFor="admin-audit-outcome" className="sr-only">
            Filter audit logs by outcome
          </label>
          <Select
            value={outcomeFilter}
            onValueChange={(val) => {
              setOutcomeFilter(val);
              setPage(1);
            }}
          >
            <SelectTrigger
              id="admin-audit-outcome"
              className="w-full bg-card text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All outcomes</SelectItem>
              <SelectItem value="success">Success</SelectItem>
              <SelectItem value="failure">Failure</SelectItem>
              <SelectItem value="denied">Denied</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {hasFilters ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setActionFilter("");
              setOutcomeFilter("all");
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
          <p className="font-medium">Unable to load audit logs</p>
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
              keyExtractor={(entry) => entry.id}
              emptyMessage="No audit entries match the current filters."
              renderItem={(entry) => (
                <div className="space-y-2 text-xs">
                  <p className="break-all font-mono font-medium text-foreground">
                    {entry.action}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant={entry.scope === "platform" ? "accent" : "secondary"}
                    >
                      {entry.scope}
                    </Badge>
                    <Badge
                      variant={
                        entry.outcome === "failure" || entry.outcome === "denied"
                          ? "destructive"
                          : "teal"
                      }
                    >
                      {entry.outcome}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground">
                    {entry.actor_email ?? entry.actor_id?.slice(0, 8) ?? "System"} ·{" "}
                    {entry.target_type}
                    {entry.target_id ? ` (${entry.target_id.slice(0, 8)})` : ""}
                  </p>
                  <p className="font-mono text-xs text-muted-foreground tabular-nums">
                    {formatDateInTimezone(entry.created_at, "UTC")}
                  </p>
                </div>
              )}
            />
          </div>

          <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
            <Table>
              <TableHeader>
                <TableRow className="bg-background">
                  <TableHead>Action</TableHead>
                  <TableHead>Scope</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead>Outcome</TableHead>
                  <TableHead>Timestamp</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="py-10 text-center text-xs text-muted-foreground"
                    >
                      No audit entries match the current filters.
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="font-mono text-xs font-medium text-foreground">
                        {entry.action}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            entry.scope === "platform" ? "accent" : "secondary"
                          }
                        >
                          {entry.scope}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {entry.actor_email ?? entry.actor_id?.slice(0, 8) ?? "System"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {entry.target_type}
                        {entry.target_id ? (
                          <span className="ml-1 font-mono text-xs text-muted-foreground">
                            ({entry.target_id.slice(0, 8)})
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            entry.outcome === "failure" || entry.outcome === "denied"
                              ? "destructive"
                              : "teal"
                          }
                        >
                          {entry.outcome}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground tabular-nums">
                        {formatDateInTimezone(entry.created_at, "UTC")}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          <nav
            aria-label="Audit logs pagination"
            className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"
          >
            <span className="tabular-nums">
              {total} total entries · Page {page} of {totalPages}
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
