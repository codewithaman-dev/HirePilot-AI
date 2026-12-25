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
              <div className="flex size-8 items-center justify-center rounded-lg bg-[#635BFF]/10 text-[#635BFF]">
                <CalendarClock className="size-4" aria-hidden="true" />
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-[#101828]">
                Interviews
              </h1>
              {hasDemoEvents || interviews.length === 0 ? (
                <Badge
                  variant="outline"
                  className="gap-1 border-amber-200 bg-amber-50 text-[11px] text-amber-800"
                >
                  <Info className="size-3" aria-hidden="true" />
                  Demo Calendar — not synced externally
                </Badge>
              ) : null}
            </div>
            <p className="text-sm text-[#667085]">
              Coordinate candidate interviews with timezone awareness, conflict
              detection, and approval-linked auditability.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Interview view mode"
              className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-pressed={viewMode === "list"}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/30 ${
                  viewMode === "list"
                    ? "bg-[#101828] text-white"
                    : "text-[#475467] hover:text-[#101828]"
                }`}
              >
                <List className="size-3.5" aria-hidden="true" />
                List
              </button>
              <button
                type="button"
                onClick={() => setViewMode("calendar")}
                aria-pressed={viewMode === "calendar"}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/30 ${
                  viewMode === "calendar"
                    ? "bg-[#101828] text-white"
                    : "text-[#475467] hover:text-[#101828]"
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
                className="bg-[#635BFF] text-white hover:bg-[#5248E5]"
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

          <p className="text-xs text-[#667085] tabular-nums">
            <span className="font-semibold text-[#101828]">
              {scheduledCount}
            </span>{" "}
            upcoming ·{" "}
            <span className="font-semibold text-[#101828]">
              {interviews.length}
            </span>{" "}
            shown
          </p>
        </div>

        {interviewsQuery.isLoading ? (
          <div className="space-y-2.5 rounded-xl border border-[#E2E8F0] bg-white p-5">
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
              className="mt-3 border-red-200 bg-white text-red-700 hover:bg-red-100"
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
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-10 text-center">
            <CalendarClock
              className="mx-auto size-8 text-[#94A3B8]"
              aria-hidden="true"
            />
            <h2 className="mt-3 text-sm font-semibold text-[#101828]">
              No interviews found
            </h2>
            <p className="mt-1 text-xs text-[#667085]">
              {statusFilter === "all"
                ? "Schedule an interview or approve a scheduling request from the AI assistant."
                : "Try switching status filters to view other interviews."}
            </p>
            {canManage && statusFilter === "all" ? (
              <Button
                type="button"
                size="sm"
                onClick={() => openCreate()}
                className="mt-4 bg-[#635BFF] text-white hover:bg-[#5248E5]"
              >
                <Plus className="size-4" aria-hidden="true" />
                Schedule interview
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white">
            <Table>
              <TableHeader>
                <TableRow className="bg-[#F8FAFC]">
                  <TableHead>Candidate & Job</TableHead>
                  <TableHead>Time & Timezone</TableHead>
                  <TableHead>Type & Interviewer</TableHead>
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
                          <p className="font-medium text-[#101828]">
                            {item.candidate_name ?? "Candidate"}
                          </p>
                          <p className="text-xs text-[#667085]">
                            {item.job_title ?? "General interview"}
                          </p>
                          {item.is_demo_event ? (
                            <span className="inline-flex items-center rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                              Demo calendar
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-[#1D2939]">
                        <p className="font-medium tabular-nums">
                          {formatDateInTimezone(item.scheduled_start, tz)}
                        </p>
                        <p className="text-[#667085]">{tz}</p>
                      </TableCell>
                      <TableCell className="text-xs text-[#1D2939]">
                        <p className="capitalize">{item.interview_type}</p>
                        {item.interviewer_name || item.interviewer_email ? (
                          <p className="truncate text-[#667085] max-w-[180px]">
                            {item.interviewer_name ?? item.interviewer_email}
                          </p>
                        ) : null}
                        {item.meeting_link ? (
                          <a
                            href={item.meeting_link}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#635BFF] hover:underline"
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
                                size="icon"
                                variant="ghost"
                                onClick={() =>
                                  void handleQuickStatus(item, "completed")
                                }
                                title="Mark completed"
                                aria-label={`Mark interview with ${item.candidate_name ?? "candidate"} completed`}
                                className="size-8 text-[#0F766E] hover:bg-[#14B8A6]/10"
                              >
                                <CheckCircle2 className="size-4" aria-hidden="true" />
                              </Button>
                            ) : null}
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() => openEdit(item)}
                              title="Edit or reschedule"
                              aria-label={`Edit interview with ${item.candidate_name ?? "candidate"}`}
                              className="size-8 text-[#475467] hover:text-[#101828]"
                            >
                              <Pencil className="size-3.5" aria-hidden="true" />
                            </Button>
                            {canDelete ? (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                onClick={() => setDeleteTarget(item)}
                                title="Delete interview"
                                aria-label={`Delete interview with ${item.candidate_name ?? "candidate"}`}
                                className="size-8 text-[#475467] hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="size-3.5" aria-hidden="true" />
                              </Button>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#667085]">
                            Read-only
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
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
