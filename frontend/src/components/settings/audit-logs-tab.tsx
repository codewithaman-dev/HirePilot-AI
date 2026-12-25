"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Lock,
  RefreshCw,
  ScrollText,
  Search,
} from "lucide-react";

import { DataTableShell } from "@/components/shared/data-table-shell";
import { ErrorState } from "@/components/shared/error-state";
import { MobileCardList } from "@/components/shared/mobile-card-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { WorkspaceState } from "@/hooks/use-workspace";
import { z } from "zod";

import { ApiError, apiRequest } from "@/lib/api";

const orgAuditLogItemSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  actor_id: z.string().nullable().optional(),
  actor_type: z.string(),
  action: z.string(),
  entity_type: z.string(),
  entity_id: z.string().nullable().optional(),
  details: z.record(z.string(), z.unknown()).optional().default({}),
  created_at: z.string(),
});

const orgAuditLogListResponseSchema = z.object({
  items: z.array(orgAuditLogItemSchema),
  total: z.number(),
  page: z.number(),
  page_size: z.number(),
  has_more: z.boolean(),
});

type OrgAuditLogListResponse = z.infer<typeof orgAuditLogListResponseSchema>;

function formatAuditTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AuditLogsTab({ workspace }: { workspace: WorkspaceState }) {
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState("");
  const [entityFilter, setEntityFilter] = useState("");
  const pageSize = 20;

  const accessToken = workspace.session?.access_token;
  const organizationId = workspace.profile?.organization_id;
  const isReady =
    workspace.configured &&
    Boolean(accessToken) &&
    Boolean(organizationId) &&
    !workspace.needsOnboarding &&
    !workspace.isSuspended;

  const trimmedAction = actionFilter.trim();
  const trimmedEntity = entityFilter.trim();

  const auditQuery = useQuery<OrgAuditLogListResponse, ApiError>({
    queryKey: [
      "settings",
      "audit-logs",
      organizationId,
      page,
      trimmedAction,
      trimmedEntity,
    ],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({
        page: String(page),
        page_size: String(pageSize),
      });
      if (trimmedAction) params.set("action", trimmedAction);
      if (trimmedEntity) params.set("entity_type", trimmedEntity);
      return apiRequest<OrgAuditLogListResponse>(
        `/api/v1/audit-logs?${params.toString()}`,
        {
          schema: orgAuditLogListResponseSchema,
          accessToken,
          organizationId,
          signal,
        }
      );
    },
    enabled: isReady,
    staleTime: 15_000,
    retry: (failureCount, error) =>
      error.status !== 403 && failureCount < 1,
  });

  if (!workspace.configured || !workspace.user || !workspace.profile) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center">
        <ScrollText
          className="mx-auto mb-2 size-5 text-muted-foreground"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-foreground">
          Sign in to inspect organization audit logs
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Audit logs are read-only and strictly scoped to your active workspace.
        </p>
      </div>
    );
  }

  const isForbidden =
    auditQuery.isError && auditQuery.error.status === 403;
  const items = auditQuery.data?.items ?? [];
  const total = auditQuery.data?.total ?? 0;
  const hasMore = auditQuery.data?.has_more ?? false;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid w-full grid-cols-1 gap-2.5 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <div className="relative w-full sm:w-52">
            <label htmlFor="org-audit-action-filter" className="sr-only">
              Filter by action
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="org-audit-action-filter"
              value={actionFilter}
              onChange={(event) => {
                setActionFilter(event.target.value);
                setPage(1);
              }}
              placeholder="Action (e.g. candidate.create)"
              className="pl-9 text-xs"
            />
          </div>

          <div className="w-full sm:w-44">
            <label htmlFor="org-audit-entity-filter" className="sr-only">
              Filter by entity type
            </label>
            <Input
              id="org-audit-entity-filter"
              value={entityFilter}
              onChange={(event) => {
                setEntityFilter(event.target.value);
                setPage(1);
              }}
              placeholder="Entity (e.g. resume)"
              className="text-xs"
            />
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void auditQuery.refetch()}
          disabled={auditQuery.isFetching}
          className="w-full sm:w-auto"
        >
          <RefreshCw
            className={`size-3.5 ${auditQuery.isFetching ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          Refresh
        </Button>
      </div>

      {auditQuery.isLoading ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : isForbidden ? (
        <div
          role="status"
          className="rounded-xl border border-hp-warning/30 bg-hp-warning-soft p-6"
        >
          <div className="flex items-start gap-3 text-hp-warning-text">
            <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold">
                Restricted audit log access
              </p>
              <p className="text-xs leading-relaxed">
                Your current workspace role does not have permission to view
                organization audit logs. Contact an organization owner or admin.
              </p>
            </div>
          </div>
        </div>
      ) : auditQuery.isError ? (
        <ErrorState
          title="Unable to load audit logs"
          message={auditQuery.error.message}
          code={auditQuery.error.code}
          requestId={auditQuery.error.requestId}
          onRetry={() => void auditQuery.refetch()}
          isRetrying={auditQuery.isFetching}
        />
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
          <ScrollText
            className="mx-auto mb-2 size-5 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="text-sm font-medium text-foreground">
            No audit events found
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {trimmedAction || trimmedEntity
              ? "Try clearing your action or entity filters."
              : "Workspace activity will appear here as events are recorded."}
          </p>
        </div>
      ) : (
        <DataTableShell
          table={
            <Table>
              <TableHeader className="bg-background">
                <TableRow>
                  <TableHead>Timestamp</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Entity</TableHead>
                  <TableHead>Actor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                      {formatAuditTime(entry.created_at)}
                    </TableCell>
                    <TableCell className="font-mono text-xs font-medium text-foreground">
                      {entry.action}
                    </TableCell>
                    <TableCell className="text-xs text-foreground">
                      <Badge variant="outline">{entry.entity_type}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      <span className="capitalize">{entry.actor_type}</span>
                      {entry.actor_id ? (
                        <span className="ml-1.5 font-mono">
                          ({entry.actor_id.slice(0, 8)})
                        </span>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          }
          mobileCards={
            <MobileCardList
              items={items}
              keyExtractor={(entry) => entry.id}
              renderItem={(entry) => (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-foreground break-all">
                      {entry.action}
                    </span>
                    <Badge variant="outline">{entry.entity_type}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="capitalize">
                      {entry.actor_type}
                      {entry.actor_id ? ` · ${entry.actor_id.slice(0, 8)}` : ""}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatAuditTime(entry.created_at)}
                    </span>
                  </div>
                </div>
              )}
            />
          }
          footer={
            <>
              <span className="tabular-nums">
                Page <strong className="text-foreground">{page}</strong> ·{" "}
                <strong className="text-foreground">{total}</strong> total
                events
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  disabled={page <= 1 || auditQuery.isFetching}
                >
                  <ChevronLeft className="size-3.5" aria-hidden="true" />
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((prev) => prev + 1)}
                  disabled={!hasMore || auditQuery.isFetching}
                >
                  Next
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </>
          }
        />
      )}
    </div>
  );
}
