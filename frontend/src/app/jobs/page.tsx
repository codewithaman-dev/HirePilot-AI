"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Briefcase,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Target,
} from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";

import {
  JobFilters,
  parseSortOption,
  type SortOptionValue,
} from "@/components/jobs/job-filters";
import { JobsSummaryCards } from "@/components/jobs/jobs-summary-cards";
import { JobsTable } from "@/components/jobs/jobs-table";

const JobDetailSheet = dynamic(
  () =>
    import("@/components/jobs/job-detail-sheet").then(
      (mod) => mod.JobDetailSheet
    ),
  { ssr: false }
);
const JobFormSheet = dynamic(
  () =>
    import("@/components/jobs/job-form-sheet").then((mod) => mod.JobFormSheet),
  { ssr: false }
);
import { AppShell } from "@/components/layout/app-shell";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  hasWorkspacePermission,
  useWorkspace,
} from "@/hooks/use-workspace";
import { ApiError } from "@/lib/api";
import {
  archiveJob,
  deleteJob,
  jobsQueryKeys,
  listJobs,
} from "@/lib/jobs-api";
import type { JobListResponse, JobSummary } from "@/lib/phase4-types";

export default function JobsPage() {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [departmentInput, setDepartmentInput] = useState("");
  const [debouncedDepartment, setDebouncedDepartment] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [employmentType, setEmploymentType] = useState<string>("all");
  const [sortValue, setSortValue] =
    useState<SortOptionValue>("created_at:desc");
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);

  const [formOpen, setFormOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<JobSummary | null>(null);
  const [viewingJob, setViewingJob] = useState<JobSummary | null>(null);
  const [jobToArchive, setJobToArchive] = useState<JobSummary | null>(null);
  const [jobToDelete, setJobToDelete] = useState<JobSummary | null>(null);
  const [isMutating, setIsMutating] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedDepartment(departmentInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [departmentInput]);

  const profile = workspace.profile;
  const organizationId = profile?.organization_id;
  const accessToken = workspace.session?.access_token;

  const canRead = hasWorkspacePermission(profile, "jobs", "read");
  const canWrite = hasWorkspacePermission(profile, "jobs", "write");
  const canDelete = hasWorkspacePermission(profile, "jobs", "delete");

  const canQuery =
    workspace.configured &&
    Boolean(accessToken) &&
    Boolean(profile) &&
    !workspace.needsOnboarding &&
    !workspace.isSuspended &&
    canRead;

  const { sortBy, sortOrder } = parseSortOption(sortValue);

  const filterParams = {
    search: debouncedSearch,
    status: statusFilter,
    employmentType,
    department: debouncedDepartment,
    sortBy,
    sortOrder,
    page,
    pageSize,
  };

  const jobsQuery = useQuery<JobListResponse, ApiError>({
    queryKey: jobsQueryKeys.list(organizationId, filterParams),
    queryFn: ({ signal }) =>
      listJobs({
        ...filterParams,
        organizationId,
        accessToken,
        signal,
      }),
    enabled: canQuery,
    placeholderData: (previousData) => previousData,
    staleTime: 15_000,
  });

  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    Boolean(departmentInput.trim()) ||
    statusFilter !== "all" ||
    employmentType !== "all" ||
    sortValue !== "created_at:desc";

  function resetFilters() {
    setSearchInput("");
    setDebouncedSearch("");
    setDepartmentInput("");
    setDebouncedDepartment("");
    setStatusFilter("all");
    setEmploymentType("all");
    setSortValue("created_at:desc");
    setPage(1);
  }

  function openCreateSheet() {
    setEditingJob(null);
    setFormOpen(true);
  }

  function openEditSheet(job: JobSummary) {
    setViewingJob(null);
    setEditingJob(job);
    setFormOpen(true);
  }

  async function handleConfirmArchive() {
    if (!jobToArchive || !canWrite) return;
    setIsMutating(true);
    try {
      const updated = await archiveJob(jobToArchive.id, organizationId, {
        accessToken,
      });
      await queryClient.invalidateQueries({ queryKey: jobsQueryKeys.lists() });
      await queryClient.invalidateQueries({
        queryKey: jobsQueryKeys.detail(organizationId, jobToArchive.id),
      });
      await queryClient.invalidateQueries({
        queryKey: ["dashboard", "overview"],
      });
      if (viewingJob?.id === jobToArchive.id) {
        setViewingJob(updated);
      }
      toast.success(`Archived "${jobToArchive.title}"`);
      setJobToArchive(null);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Failed to archive job requisition."
      );
    } finally {
      setIsMutating(false);
    }
  }

  async function handleConfirmDelete() {
    if (!jobToDelete || !canDelete) return;
    setIsMutating(true);
    try {
      await deleteJob(jobToDelete.id, organizationId, { accessToken });
      await queryClient.invalidateQueries({ queryKey: jobsQueryKeys.lists() });
      await queryClient.invalidateQueries({
        queryKey: ["dashboard", "overview"],
      });
      if (viewingJob?.id === jobToDelete.id) {
        setViewingJob(null);
      }
      toast.success(`Deleted "${jobToDelete.title}"`);
      setJobToDelete(null);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Failed to delete job requisition."
      );
    } finally {
      setIsMutating(false);
    }
  }

  const items = jobsQuery.data?.items ?? [];
  const total = jobsQuery.data?.total ?? 0;
  const totalPages = jobsQuery.data?.total_pages ?? 0;

  return (
    <AppShell>
      {workspace.authLoading || workspace.profileLoading ? (
        <LoadingSkeleton variant="page" />
      ) : !workspace.configured ? (
        <EmptyState
          headingAs="h1"
          icon={Lock}
          badge="Configuration required"
          title="Configure Supabase to manage jobs"
          description="Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in frontend/.env.local to authenticate and manage organization requisitions."
        />
      ) : !workspace.user ? (
        <EmptyState
          headingAs="h1"
          icon={ShieldCheck}
          badge="Authentication required"
          title="Sign in to view Jobs & Rubrics"
          description="Sign in with your organization account to create job requisitions, analyze descriptions, and configure candidate scoring weights."
          action={
            <Button asChild variant="accent">
              <Link href="/login">Sign in</Link>
            </Button>
          }
        />
      ) : workspace.isSuspended ? (
        <ErrorState
          title="Organization membership suspended"
          message="Your access to this workspace is currently suspended. Contact an organization owner or administrator."
        />
      ) : workspace.needsOnboarding || !profile ? (
        <EmptyState
          headingAs="h1"
          icon={ShieldCheck}
          badge="Onboarding required"
          title="Create your organization workspace first"
          description="Complete onboarding to unlock tenant-isolated job requisitions and candidate matching."
          action={
            <Button asChild variant="accent">
              <Link href="/onboarding">Complete onboarding</Link>
            </Button>
          }
        />
      ) : workspace.profileError ? (
        <ErrorState
          title="Unable to verify workspace profile"
          message={workspace.profileError.message}
          code={workspace.profileError.code}
          requestId={workspace.profileError.requestId}
        />
      ) : !canRead ? (
        <ErrorState
          title="Access restricted"
          message="Your current role does not include jobs read permissions."
        />
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          className="space-y-5"
        >
          <div className="flex flex-col gap-4 rounded-xl border border-border bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-semibold tracking-tight text-foreground">
                  Jobs &amp; Rubrics
                </h1>
                <Badge variant="accent" className="tabular-nums">
                  <Briefcase className="size-3" aria-hidden="true" />
                  {total} requisition{total === 1 ? "" : "s"}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Author role requisitions, separate mandatory vs. preferred criteria, and configure deterministic rubric weights.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void jobsQuery.refetch()}
                disabled={jobsQuery.isFetching}
              >
                <RefreshCw
                  className={`size-3.5 ${
                    jobsQuery.isFetching ? "animate-spin" : ""
                  }`}
                  aria-hidden="true"
                />
                Refresh
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/matching">
                  <Target className="size-3.5" aria-hidden="true" />
                  Matching workspace
                </Link>
              </Button>
              {canWrite ? (
                <Button
                  type="button"
                  variant="accent"
                  size="sm"
                  onClick={openCreateSheet}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  Create job
                </Button>
              ) : null}
            </div>
          </div>

          {!canWrite ? (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-foreground"
            >
              <Lock
                className="size-4 shrink-0 text-amber-600"
                aria-hidden="true"
              />
              <span>
                You have read-only access to job requisitions. Creating, editing, or archiving jobs requires Recruiter, Admin, or Owner permissions.
              </span>
            </div>
          ) : null}

          <JobsSummaryCards items={items} total={total} />

          <JobFilters
            search={searchInput}
            status={statusFilter}
            employmentType={employmentType}
            department={departmentInput}
            sortValue={sortValue}
            onSearchChange={setSearchInput}
            onStatusChange={(value) => {
              setStatusFilter(value);
              setPage(1);
            }}
            onEmploymentTypeChange={(value) => {
              setEmploymentType(value);
              setPage(1);
            }}
            onDepartmentChange={setDepartmentInput}
            onSortChange={(value) => {
              setSortValue(value);
              setPage(1);
            }}
            onReset={resetFilters}
            hasActiveFilters={hasActiveFilters}
          />

          {jobsQuery.isLoading ? (
            <LoadingSkeleton variant="card" />
          ) : jobsQuery.isError ? (
            <ErrorState
              title="Failed to load job requisitions"
              message={jobsQuery.error.message}
              code={jobsQuery.error.code}
              requestId={jobsQuery.error.requestId}
              onRetry={() => {
                void jobsQuery.refetch();
              }}
              isRetrying={jobsQuery.isFetching}
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={Briefcase}
              badge={hasActiveFilters ? "No matching jobs" : "No requisitions"}
              title={
                hasActiveFilters
                  ? "No job requisitions match your current filters"
                  : "Create your first job requisition"
              }
              description={
                hasActiveFilters
                  ? "Adjust or clear your search query, status tab, department, or employment type filter to view other requisitions."
                  : "Paste a job description to automatically extract mandatory skills, preferred qualifications, minimum experience, and weighted matching criteria."
              }
              action={
                <div className="flex flex-wrap gap-2.5">
                  {hasActiveFilters ? (
                    <Button type="button" variant="outline" onClick={resetFilters}>
                      Clear all filters
                    </Button>
                  ) : null}
                  {canWrite ? (
                    <Button
                      type="button"
                      variant="accent"
                      onClick={openCreateSheet}
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      Create job requisition
                    </Button>
                  ) : null}
                </div>
              }
            />
          ) : (
            <JobsTable
              items={items}
              total={total}
              page={page}
              pageSize={pageSize}
              totalPages={totalPages}
              canWrite={canWrite}
              canDelete={canDelete}
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
              onViewJob={setViewingJob}
              onEditJob={openEditSheet}
              onRequestArchive={setJobToArchive}
              onRequestDelete={setJobToDelete}
            />
          )}
        </motion.div>
      )}

      <JobFormSheet
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditingJob(null);
        }}
        job={editingJob}
        organizationId={organizationId}
        accessToken={accessToken}
        onSaved={(savedJob) => {
          if (viewingJob?.id === savedJob.id) {
            setViewingJob(savedJob);
          }
        }}
      />

      <JobDetailSheet
        open={Boolean(viewingJob)}
        onOpenChange={(open) => {
          if (!open) setViewingJob(null);
        }}
        job={viewingJob}
        organizationId={organizationId}
        accessToken={accessToken}
        canWrite={canWrite}
        canDelete={canDelete}
        onEdit={openEditSheet}
        onRequestArchive={setJobToArchive}
        onRequestDelete={setJobToDelete}
      />

      <ConfirmDialog
        open={Boolean(jobToArchive)}
        onOpenChange={(open) => {
          if (!open) setJobToArchive(null);
        }}
        title="Archive job requisition?"
        description={
          jobToArchive
            ? `Move "${jobToArchive.title}" to archived status? Existing candidate match records are preserved and can still be viewed.`
            : ""
        }
        confirmLabel="Archive job"
        isConfirming={isMutating}
        onConfirm={handleConfirmArchive}
      />

      <ConfirmDialog
        open={Boolean(jobToDelete)}
        onOpenChange={(open) => {
          if (!open) setJobToDelete(null);
        }}
        title="Delete job requisition?"
        description={
          jobToDelete
            ? `Permanently delete "${jobToDelete.title}" and all associated candidate match scores in this organization? This action cannot be undone.`
            : ""
        }
        confirmLabel="Delete job"
        destructive
        isConfirming={isMutating}
        onConfirm={handleConfirmDelete}
      />
    </AppShell>
  );
}
