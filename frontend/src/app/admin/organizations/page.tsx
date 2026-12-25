"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Loader2, Search } from "lucide-react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import { MobileCardList } from "@/components/shared/mobile-card-list";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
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
  getAdminOrgDetail,
  listAdminOrganizations,
  updateAdminOrgStatus,
} from "@/lib/admin-api";
import type { AdminOrgItem } from "@/lib/admin-types";
import { ApiError } from "@/lib/api";
import { formatDateInTimezone } from "@/lib/approvals-api";

export default function AdminOrganizationsPage() {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  const accessToken = workspace.session?.access_token;
  const isSuperAdmin = Boolean(
    workspace.user && workspace.profile?.is_super_admin === true
  );

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const [confirmOrg, setConfirmOrg] = useState<AdminOrgItem | null>(null);
  const [confirmNextStatus, setConfirmNextStatus] = useState<
    "active" | "suspended"
  >("suspended");
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const orgsQuery = useQuery({
    queryKey: adminQueryKeys.organizations({
      page,
      search,
      status: statusFilter,
    }),
    queryFn: ({ signal }) =>
      listAdminOrganizations(
        { page, pageSize: 20, search, status: statusFilter },
        { accessToken, signal }
      ),
    enabled: isSuperAdmin && Boolean(accessToken),
    staleTime: 15_000,
  });

  const detailQuery = useQuery({
    queryKey: adminQueryKeys.orgDetail(selectedOrgId ?? "none"),
    queryFn: ({ signal }) =>
      getAdminOrgDetail(selectedOrgId!, { accessToken, signal }),
    enabled: isSuperAdmin && detailOpen && Boolean(selectedOrgId),
  });

  const handleConfirmStatus = async () => {
    if (!confirmOrg) return;
    setUpdatingStatus(true);
    try {
      await updateAdminOrgStatus(confirmOrg.id, confirmNextStatus, undefined, {
        accessToken,
      });
      toast.success(
        `Organization ${confirmNextStatus === "suspended" ? "suspended" : "activated"}`
      );
      setConfirmOrg(null);
      void queryClient.invalidateQueries({
        queryKey: ["admin", "organizations"],
      });
      void queryClient.invalidateQueries({
        queryKey: adminQueryKeys.overview(),
      });
      if (selectedOrgId) {
        void queryClient.invalidateQueries({
          queryKey: adminQueryKeys.orgDetail(selectedOrgId),
        });
      }
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Unable to update organization status."
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  const orgs = orgsQuery.data?.items ?? [];
  const total = orgsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 20));
  const detail = detailQuery.data;
  const hasFilters = Boolean(search.trim()) || statusFilter !== "all";

  return (
    <AdminShell
      title="Organizations"
      description="Monitor tenant workspaces, usage counts, and privacy-safe candidate and job metadata"
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative w-full sm:w-auto sm:min-w-[200px] sm:flex-1 sm:max-w-xs">
          <label htmlFor="admin-orgs-search" className="sr-only">
            Search organizations by name or slug
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="admin-orgs-search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search name or slug"
            className="bg-card pl-9 text-sm"
          />
        </div>

        <div className="w-full sm:w-[152px]">
          <label htmlFor="admin-orgs-status" className="sr-only">
            Filter by organization status
          </label>
          <Select
            value={statusFilter}
            onValueChange={(val) => {
              setStatusFilter(val);
              setPage(1);
            }}
          >
            <SelectTrigger
              id="admin-orgs-status"
              className="w-full bg-card text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="suspended">Suspended</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {hasFilters ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch("");
              setStatusFilter("all");
              setPage(1);
            }}
            className="h-10 text-xs text-muted-foreground sm:h-9"
          >
            Clear filters
          </Button>
        ) : null}
      </div>

      {orgsQuery.isLoading ? (
        <Skeleton className="h-72 rounded-xl" />
      ) : orgsQuery.isError ? (
        <div
          role="alert"
          className="rounded-xl border border-hp-error/30 bg-hp-error-soft p-5 text-sm text-hp-error-text"
        >
          <p className="font-medium">Unable to load organizations</p>
          <p className="mt-1 text-xs">
            {orgsQuery.error instanceof ApiError
              ? orgsQuery.error.message
              : "Please try again"}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void orgsQuery.refetch()}
            className="mt-3"
          >
            Retry
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="md:hidden">
            <MobileCardList
              items={orgs}
              keyExtractor={(org) => org.id}
              emptyMessage="No organizations match the current filters"
              renderItem={(org) => {
                const nextStatus =
                  org.status === "active" ? "suspended" : "active";
                return (
                  <div className="space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">
                          {org.name}
                        </p>
                        <p className="truncate font-mono text-xs text-muted-foreground">
                          {org.slug}
                        </p>
                      </div>
                      <Badge
                        variant={
                          org.status === "suspended" ? "destructive" : "teal"
                        }
                      >
                        {org.status}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-muted-foreground tabular-nums">
                      <span>Members: {org.member_count}</span>
                      <span>Candidates: {org.candidate_count}</span>
                      <span>Jobs: {org.job_count}</span>
                      <span>Agent runs: {org.agent_run_count}</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedOrgId(org.id);
                          setDetailOpen(true);
                        }}
                        className="h-10 flex-1 text-xs"
                      >
                        <Eye className="size-3.5" aria-hidden="true" />
                        Inspect
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setConfirmOrg(org);
                          setConfirmNextStatus(nextStatus);
                        }}
                        className={
                          nextStatus === "suspended"
                            ? "h-10 flex-1 border-hp-error/30 text-xs text-hp-error-text hover:bg-hp-error-soft"
                            : "h-10 flex-1 border-hp-teal/30 text-xs text-hp-teal-text hover:bg-hp-teal-soft"
                        }
                      >
                        {nextStatus === "suspended" ? "Suspend" : "Activate"}
                      </Button>
                    </div>
                  </div>
                );
              }}
            />
          </div>

          <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
            <Table>
              <TableHeader>
                <TableRow className="bg-background">
                  <TableHead>Organization</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Members</TableHead>
                  <TableHead className="text-right">Candidates</TableHead>
                  <TableHead className="text-right">Jobs</TableHead>
                  <TableHead className="text-right">Agent runs</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orgs.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="py-10 text-center text-xs text-muted-foreground"
                    >
                      No organizations match the current filters
                    </TableCell>
                  </TableRow>
                ) : (
                  orgs.map((org) => {
                    const nextStatus =
                      org.status === "active" ? "suspended" : "active";
                    return (
                      <TableRow key={org.id}>
                        <TableCell>
                          <p className="font-medium text-foreground">{org.name}</p>
                          <p className="font-mono text-xs text-muted-foreground">
                            {org.slug}
                          </p>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              org.status === "suspended" ? "destructive" : "teal"
                            }
                          >
                            {org.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {org.member_count}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {org.candidate_count}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {org.job_count}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {org.agent_run_count}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedOrgId(org.id);
                                setDetailOpen(true);
                              }}
                              className="h-8 text-xs"
                            >
                              <Eye className="size-3.5" aria-hidden="true" />
                              Inspect
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setConfirmOrg(org);
                                setConfirmNextStatus(nextStatus);
                              }}
                              className={
                                nextStatus === "suspended"
                                  ? "h-8 border-hp-error/30 text-xs text-hp-error-text hover:bg-hp-error-soft"
                                  : "h-8 border-hp-teal/30 text-xs text-hp-teal-text hover:bg-hp-teal-soft"
                              }
                            >
                              {nextStatus === "suspended"
                                ? "Suspend"
                                : "Activate"}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          <nav
            aria-label="Organizations pagination"
            className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"
          >
            <span className="tabular-nums">
              {total} total {total === 1 ? "organization" : "organizations"} ·
              Page {page} of {totalPages}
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

      <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
        <SheetContent side="right" className="flex w-full flex-col p-0 sm:max-w-lg">
          <SheetHeader className="border-b border-border px-5 py-4">
            <SheetTitle className="text-base">
              {detail?.name ?? "Organization details"}
            </SheetTitle>
            <SheetDescription>
              Privacy-safe summary (excludes raw resume text, emails, phones,
              and storage URLs).
            </SheetDescription>
          </SheetHeader>

          <ScrollArea className="min-h-0 flex-1">
            {detailQuery.isLoading ? (
              <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                Loading organization...
              </div>
            ) : detail ? (
              <div className="space-y-5 p-5">
                <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-background p-3.5 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Slug</dt>
                    <dd className="break-all font-mono text-foreground">{detail.slug}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Status</dt>
                    <dd className="font-medium capitalize text-foreground">
                      {detail.status}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Resumes</dt>
                    <dd className="font-mono text-foreground tabular-nums">
                      {detail.resume_count}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Created</dt>
                    <dd className="text-foreground">
                      {formatDateInTimezone(detail.created_at, "UTC")}
                    </dd>
                  </div>
                </dl>

                <div className="space-y-2">
                  <h2 className="text-xs font-semibold text-foreground">
                    Members ({detail.members.length})
                  </h2>
                  <ul className="divide-y divide-border rounded-lg border border-border bg-card px-3">
                    {detail.members.length === 0 ? (
                      <li className="py-3 text-xs text-muted-foreground">
                        No members.
                      </li>
                    ) : (
                      detail.members.map((m) => (
                        <li
                          key={m.user_id}
                          className="flex items-center justify-between gap-2 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">
                              {m.full_name ?? m.email ?? m.user_id.slice(0, 8)}
                            </p>
                            {m.email ? (
                              <p className="truncate font-mono text-xs text-muted-foreground">
                                {m.email}
                              </p>
                            ) : null}
                          </div>
                          <Badge variant="outline" className="capitalize">
                            {m.role.replace("_", " ")}
                          </Badge>
                        </li>
                      ))
                    )}
                  </ul>
                </div>

                <div className="space-y-2">
                  <h2 className="text-xs font-semibold text-foreground">
                    Candidates ({detail.candidates.length})
                  </h2>
                  <ul className="divide-y divide-border rounded-lg border border-border bg-card px-3">
                    {detail.candidates.length === 0 ? (
                      <li className="py-3 text-xs text-muted-foreground">
                        No candidates yet.
                      </li>
                    ) : (
                      detail.candidates.map((c) => (
                        <li
                          key={c.id}
                          className="flex items-center justify-between gap-2 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">
                              {c.full_name}
                            </p>
                            {c.current_title ? (
                              <p className="truncate text-xs text-muted-foreground">
                                {c.current_title}
                              </p>
                            ) : null}
                          </div>
                          <Badge variant="secondary">{c.pipeline_stage}</Badge>
                        </li>
                      ))
                    )}
                  </ul>
                </div>

                <div className="space-y-2">
                  <h2 className="text-xs font-semibold text-foreground">
                    Jobs ({detail.jobs.length})
                  </h2>
                  <ul className="divide-y divide-border rounded-lg border border-border bg-card px-3">
                    {detail.jobs.length === 0 ? (
                      <li className="py-3 text-xs text-muted-foreground">
                        No jobs yet.
                      </li>
                    ) : (
                      detail.jobs.map((j) => (
                        <li
                          key={j.id}
                          className="flex items-center justify-between gap-2 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">
                              {j.title}
                            </p>
                            {j.department ? (
                              <p className="truncate text-xs text-muted-foreground">
                                {j.department}
                              </p>
                            ) : null}
                          </div>
                          <Badge variant="outline">{j.status}</Badge>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              </div>
            ) : null}
          </ScrollArea>
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={Boolean(confirmOrg)}
        onOpenChange={(open) => {
          if (!open && !updatingStatus) setConfirmOrg(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmNextStatus === "suspended"
                ? "Suspend organization?"
                : "Activate organization?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmOrg?.name ?? "This organization"} status will be set to{" "}
              {confirmNextStatus} and recorded in the platform audit log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={updatingStatus}>
              Cancel
            </AlertDialogCancel>
            <Button
              type="button"
              variant={
                confirmNextStatus === "suspended" ? "destructive" : "accent"
              }
              disabled={updatingStatus}
              onClick={() => void handleConfirmStatus()}
            >
              {updatingStatus ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : null}
              {confirmNextStatus === "suspended"
                ? "Suspend organization"
                : "Activate organization"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminShell>
  );
}
