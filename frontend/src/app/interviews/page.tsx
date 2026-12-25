"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  Info,
  List,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { InterviewCalendarGrid } from "@/components/interviews/interview-calendar-grid";
import { InterviewFormDialog } from "@/components/interviews/interview-form-dialog";
import { DataTableShell } from "@/components/shared/data-table-shell";
import { MobileCardList } from "@/components/shared/mobile-card-list";
import { AppShell } from "@/components/layout/app-shell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  hasWorkspacePermission,
  useWorkspace,
} from "@/hooks/use-workspace";
import { ApiError } from "@/lib/api";
import {
  formatDateInTimezone,
  phase6QueryKeys,
} from "@/lib/approvals-api";
import { candidatesQueryKeys, listCandidates } from "@/lib/candidates-api";
import {
  deleteInterview,
  getInterviewStatusMeta,
  listInterviews,
  updateInterview,
} from "@/lib/interviews-api";
import { jobsQueryKeys, listJobs } from "@/lib/jobs-api";
import type {
  InterviewEventItem,
  InterviewStatus,
} from "@/lib/phase6-types";

const STATUS_TABS: readonly { value: InterviewStatus | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "scheduled", label: "Scheduled" },
  { value: "rescheduled", label: "Rescheduled" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "no_show", label: "No show" },
];

export default function InterviewsPage() {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();

  const accessToken = workspace.session?.access_token;
  const organizationId = workspace.profile?.organization_id;
  const isReady =
    workspace.configured && Boolean(accessToken) && Boolean(organizationId);
  const role = workspace.profile?.role;

  const canManage =
    hasWorkspacePermission(workspace.profile, "interviews", "write") ||
    hasWorkspacePermission(workspace.profile, "interviews", "create") ||
    role === "owner" ||
    role === "admin" ||
    role === "recruiter" ||
    role === "hiring_manager";

  // Explicitly prevent hiring_manager from deleting interviews.
  const canDelete =
    role !== "hiring_manager" &&
    (hasWorkspacePermission(workspace.profile, "interviews", "delete") ||
      role === "owner" ||
      role === "admin" ||
      role === "recruiter");

  const [statusFilter, setStatusFilter] = useState<InterviewStatus | "all">("all");
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");

  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingInterview, setEditingInterview] =
    useState<InterviewEventItem | null>(null);
  const [defaultDateIso, setDefaultDateIso] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InterviewEventItem | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const interviewsQuery = useQuery({
    queryKey: phase6QueryKeys.interviews(organizationId, statusFilter),
    queryFn: ({ signal }) =>
      listInterviews(
        { status: statusFilter, page: 1, pageSize: 100 },
        { organizationId, accessToken, signal }
      ),
    enabled: isReady,
    staleTime: 15_000,
  });

  const candidatesQuery = useQuery({
    queryKey: candidatesQueryKeys.list(organizationId, { page: 1, pageSize: 100 }),
    queryFn: ({ signal }) =>
      listCandidates({
        organizationId,
        accessToken,
        page: 1,
        pageSize: 100,
        signal,
      }),
    enabled: isReady && canManage,
    staleTime: 60_000,
  });

  const jobsQuery = useQuery({
    queryKey: jobsQueryKeys.list(organizationId, { page: 1, pageSize: 100 }),
    queryFn: ({ signal }) =>
      listJobs({
        organizationId,
        accessToken,
        page: 1,
        pageSize: 100,
        signal,
      }),
    enabled: isReady && canManage,
    staleTime: 60_000,
  });

  const interviews = useMemo(
    () => interviewsQuery.data?.items ?? [],
    [interviewsQuery.data]
  );

  const candidateOptions = useMemo(
    () =>
      (candidatesQuery.data?.items ?? []).map((cand) => ({
        id: cand.id,
        label: cand.full_name,
      })),
    [candidatesQuery.data]
  );

  const jobOptions = useMemo(
    () =>
      (jobsQuery.data?.items ?? []).map((job) => ({
        id: job.id,
        label: job.title,
      })),
    [jobsQuery.data]
  );

  const hasDemoEvents = interviews.some((item) => item.is_demo_event);
  const scheduledCount = interviews.filter(
    (item) => item.status === "scheduled" || item.status === "rescheduled"
  ).length;

  const invalidateInterviews = () => {
    void queryClient.invalidateQueries({
      queryKey: ["interviews", organizationId ?? "none"],
    });
  };

  const openCreate = (isoDate?: string) => {
    setEditingInterview(null);
    setDefaultDateIso(isoDate ?? null);
    setDialogOpen(true);
  };

  const openEdit = (interview: InterviewEventItem) => {
    setEditingInterview(interview);
    setDefaultDateIso(null);
    setDialogOpen(true);
  };

  const handleQuickStatus = async (
    interview: InterviewEventItem,
    nextStatus: InterviewStatus
  ) => {
    try {
      await updateInterview(
        interview.id,
        { status: nextStatus },
        { organizationId, accessToken }
      );
      toast.success(
        `Interview marked as ${getInterviewStatusMeta(nextStatus).label.toLowerCase()}.`
      );
      invalidateInterviews();
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Unable to update interview status."
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteInterview(deleteTarget.id, { organizationId, accessToken });
      toast.success("Interview deleted.");
      setDeleteTarget(null);
      invalidateInterviews();
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Unable to delete interview."
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex size-8 items-center justify-center rounded-lg bg-hp-accent-soft text-hp-accent-text">
                <CalendarClock className="size-4" aria-hidden="true" />
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-foreground">
                Interviews
              </h1>
              {hasDemoEvents || interviews.length === 0 ? (
                <Badge
                  variant="outline"
                  className="gap-1 border-amber-200 bg-amber-50 text-xs text-amber-800"
                >
                  <Info className="size-3" aria-hidden="true" />
                  Demo Calendar — not synced externally
                </Badge>
              ) : null}
            </div>
            <p className="text-sm text-muted-foreground">
              Coordinate candidate interviews with timezone awareness, conflict
              detection, and approval-linked auditability.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Interview view mode"
              className="inline-flex rounded-lg border border-border bg-card p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-pressed={viewMode === "list"}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 ${
                  viewMode === "list"
                    ? "bg-primary text-white"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <List className="size-3.5" aria-hidden="true" />
                List
              </button>
              <button
                type="button"
                onClick={() => setViewMode("calendar")}
                aria-pressed={viewMode === "calendar"}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 ${
                  viewMode === "calendar"
                    ? "bg-primary text-white"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <CalendarDays className="size-3.5" aria-hidden="true" />
                Calendar
              </button>
            </div>

            {canManage ? (
              <Button
                type="button"
                size="sm"
                onClick={() => openCreate()}
                className="bg-hp-accent text-white hover:bg-hp-accent-hover"
              >
                <Plus className="size-4" aria-hidden="true" />
                Schedule interview
              </Button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            value={statusFilter}
            onValueChange={(val) =>
              setStatusFilter(val as InterviewStatus | "all")
            }
          >
            <TabsList className="flex-wrap h-auto">
              {STATUS_TABS.map((tab) => (
                <TabsTrigger key={tab.value} value={tab.value} className="text-xs">
                  {tab.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          <p className="text-xs text-muted-foreground tabular-nums">
            <span className="font-semibold text-foreground">
              {scheduledCount}
            </span>{" "}
            upcoming ·{" "}
            <span className="font-semibold text-foreground">
              {interviews.length}
            </span>{" "}
            shown
          </p>
        </div>

        {interviewsQuery.isLoading ? (
          <div className="space-y-2.5 rounded-xl border border-border bg-card p-5">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : interviewsQuery.isError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"
          >
            <p className="font-semibold">Unable to load interviews</p>
            <p className="mt-1 text-xs text-red-700">
              {interviewsQuery.error instanceof ApiError
                ? interviewsQuery.error.message
                : "Please try again."}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void interviewsQuery.refetch()}
              className="mt-3 border-red-200 bg-card text-red-700 hover:bg-red-100"
            >
              Retry
            </Button>
          </div>
        ) : viewMode === "calendar" ? (
          <InterviewCalendarGrid
            year={calYear}
            monthIndex={calMonth}
            interviews={interviews}
            onChangeMonth={(y, m) => {
              setCalYear(y);
              setCalMonth(m);
            }}
            onSelectInterview={(item) => {
              if (canManage) openEdit(item);
            }}
            onSelectDay={canManage ? (iso) => openCreate(iso) : undefined}
          />
        ) : interviews.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
            <CalendarClock
              className="mx-auto size-8 text-muted-foreground"
              aria-hidden="true"
            />
            <h2 className="mt-3 text-sm font-semibold text-foreground">
              No interviews found
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {statusFilter === "all"
                ? "Schedule an interview or approve a scheduling request from the AI assistant."
                : "Try switching status filters to view other interviews."}
            </p>
            {canManage && statusFilter === "all" ? (
              <Button
                type="button"
                size="sm"
                onClick={() => openCreate()}
                className="mt-4 bg-hp-accent text-white hover:bg-hp-accent-hover"
              >
                <Plus className="size-4" aria-hidden="true" />
                Schedule interview
              </Button>
            ) : null}
          </div>
        ) : (
          <DataTableShell
            table={
              <Table>
                <TableHeader>
                  <TableRow className="bg-background">
                    <TableHead>Candidate &amp; Job</TableHead>
                    <TableHead>Time &amp; Timezone</TableHead>
                    <TableHead>Type &amp; Interviewer</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {interviews.map((item) => {
                    const statusMeta = getInterviewStatusMeta(item.status);
                    const tz = item.timezone || "UTC";
                    return (
                      <TableRow key={item.id}>
                        <TableCell>
                          <div className="space-y-0.5">
                            <p className="font-medium text-foreground">
                              {item.candidate_name ?? "Candidate"}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {item.job_title ?? "General interview"}
                            </p>
                            {item.is_demo_event ? (
                              <Badge variant="warning">Demo calendar</Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-foreground">
                          <p className="font-medium tabular-nums">
                            {formatDateInTimezone(item.scheduled_start, tz)}
                          </p>
                          <p className="text-muted-foreground">{tz}</p>
                        </TableCell>
                        <TableCell className="text-xs text-foreground">
                          <p className="capitalize">{item.interview_type}</p>
                          {item.interviewer_name || item.interviewer_email ? (
                            <p className="max-w-[180px] truncate text-muted-foreground">
                              {item.interviewer_name ?? item.interviewer_email}
                            </p>
                          ) : null}
                          {item.meeting_link ? (
                            <a
                              href={item.meeting_link}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-hp-accent-text hover:underline"
                            >
                              Meeting link
                              <ExternalLink className="size-3" aria-hidden="true" />
                            </a>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={statusMeta.className}
                          >
                            {statusMeta.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {canManage ? (
                            <div className="inline-flex items-center gap-1">
                              {item.status === "scheduled" ||
                              item.status === "rescheduled" ? (
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  onClick={() =>
                                    void handleQuickStatus(item, "completed")
                                  }
                                  title="Mark completed"
                                  aria-label={`Mark interview with ${item.candidate_name ?? "candidate"} completed`}
                                  className="text-hp-teal-text hover:bg-hp-teal-soft"
                                >
                                  <CheckCircle2 className="size-4" aria-hidden="true" />
                                </Button>
                              ) : null}
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                onClick={() => openEdit(item)}
                                title="Edit or reschedule"
                                aria-label={`Edit interview with ${item.candidate_name ?? "candidate"}`}
                                className="text-muted-foreground hover:text-foreground"
                              >
                                <Pencil className="size-3.5" aria-hidden="true" />
                              </Button>
                              {canDelete ? (
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  onClick={() => setDeleteTarget(item)}
                                  title="Delete interview"
                                  aria-label={`Delete interview with ${item.candidate_name ?? "candidate"}`}
                                  className="text-muted-foreground hover:bg-hp-error-soft hover:text-hp-error-text"
                                >
                                  <Trash2 className="size-3.5" aria-hidden="true" />
                                </Button>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              Read-only
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            }
            mobileCards={
              <MobileCardList
                items={interviews}
                keyExtractor={(item) => item.id}
                renderItem={(item) => {
                  const statusMeta = getInterviewStatusMeta(item.status);
                  const tz = item.timezone || "UTC";
                  return (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-semibold text-foreground">
                            {item.candidate_name ?? "Candidate"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {item.job_title ?? "General interview"}
                          </p>
                        </div>
                        <Badge variant="outline" className={statusMeta.className}>
                          {statusMeta.label}
                        </Badge>
                      </div>
                      <div className="space-y-1 text-xs text-muted-foreground">
                        <p className="font-medium text-foreground tabular-nums">
                          {formatDateInTimezone(item.scheduled_start, tz)} ({tz})
                        </p>
                        <p className="capitalize">
                          {item.interview_type}
                          {item.interviewer_name || item.interviewer_email
                            ? ` · ${item.interviewer_name ?? item.interviewer_email}`
                            : ""}
                        </p>
                        {item.is_demo_event ? (
                          <Badge variant="warning">Demo calendar</Badge>
                        ) : null}
                        {item.meeting_link ? (
                          <div>
                            <a
                              href={item.meeting_link}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-hp-accent-text hover:underline"
                            >
                              Meeting link
                              <ExternalLink className="size-3" aria-hidden="true" />
                            </a>
                          </div>
                        ) : null}
                      </div>
                      {canManage ? (
                        <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                          {item.status === "scheduled" ||
                          item.status === "rescheduled" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                void handleQuickStatus(item, "completed")
                              }
                              className="text-hp-teal-text"
                            >
                              <CheckCircle2 className="size-3.5" aria-hidden="true" />
                              Complete
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openEdit(item)}
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                            Edit
                          </Button>
                          {canDelete ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setDeleteTarget(item)}
                              className="text-hp-error-text hover:bg-hp-error-soft"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                              Delete
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                }}
              />
            }
          />
        )}
      </div>

      <InterviewFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        interview={editingInterview}
        defaultDateIso={defaultDateIso}
        candidates={candidateOptions}
        jobs={jobOptions}
        organizationId={organizationId}
        accessToken={accessToken}
        onSaved={invalidateInterviews}
      />

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete interview?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the interview record for{" "}
              {deleteTarget?.candidate_name ?? "this candidate"}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
