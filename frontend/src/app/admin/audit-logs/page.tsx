"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";

import { AdminShell } from "@/components/admin/admin-shell";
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
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <label htmlFor="admin-audit-action" className="sr-only">
            Filter audit logs by action
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#667085]"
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
            className="bg-white pl-9 text-sm"
          />
        </div>
        <div>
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
              className="w-[152px] bg-white text-xs"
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
            className="h-9 text-xs text-[#475467]"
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
          className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"
        >
          <p className="font-medium">Unable to load audit logs</p>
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
      ) : (
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white">
            <Table>
              <TableHeader>
                <TableRow className="bg-[#F8FAFC]">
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
                      className="py-10 text-center text-xs text-[#667085]"
                    >
                      No audit entries match the current filters.
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="font-mono text-xs font-medium text-[#101828]">
                        {entry.action}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            entry.scope === "platform"
                              ? "border-[#635BFF]/25 bg-[#635BFF]/10 text-[11px] text-[#635BFF]"
                              : "border-[#E2E8F0] bg-[#F8FAFC] text-[11px] text-[#475467]"
                          }
                        >
                          {entry.scope}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-[#475467]">
                        {entry.actor_email ?? entry.actor_id?.slice(0, 8) ?? "System"}
                      </TableCell>
                      <TableCell className="text-xs text-[#475467]">
                        {entry.target_type}
                        {entry.target_id ? (
                          <span className="ml-1 font-mono text-[11px] text-[#667085]">
                            ({entry.target_id.slice(0, 8)})
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            entry.outcome === "failure" || entry.outcome === "denied"
                              ? "border-red-200 bg-red-50 text-[11px] text-red-700"
                              : "border-[#14B8A6]/30 bg-[#14B8A6]/10 text-[11px] text-[#0F766E]"
                          }
                        >
                          {entry.outcome}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-[#667085] tabular-nums">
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
            className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#667085]"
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
                className="h-8 text-xs"
              >
                Previous
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-8 text-xs"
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
