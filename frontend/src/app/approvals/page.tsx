"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Check,
  Clock,
  Eye,
  Info,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { ApprovalDecisionDialog } from "@/components/approvals/approval-decision-dialog";
import { ApprovalDetailSheet } from "@/components/approvals/approval-detail-sheet";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  hasWorkspacePermission,
  useWorkspace,
} from "@/hooks/use-workspace";
import { ApiError } from "@/lib/api";
import {
  decideApproval,
  formatDateInTimezone,
  getApprovalDetail,
  getApprovalStatusMeta,
  getExpiryMeta,
  isApprovalDemoOrMock,
  listApprovals,
  phase6QueryKeys,
} from "@/lib/approvals-api";
import type {
  ApprovalRequestItem,
  ApprovalStatus,
} from "@/lib/phase6-types";
import { cn } from "@/lib/utils";

const STATUS_TABS: readonly { value: ApprovalStatus | "all"; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "executed", label: "Executed" },
  { value: "rejected", label: "Rejected" },
  { value: "expired", label: "Expired" },
  { value: "failed", label: "Failed" },
  { value: "all", label: "All" },
];

function formatAction(action: string): string {
  return action.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export default function ApprovalsPage() {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();

  const accessToken = workspace.session?.access_token;
  const organizationId = workspace.profile?.organization_id;
  const isReady =
    workspace.configured && Boolean(accessToken) && Boolean(organizationId);
  const role = workspace.profile?.role;

  const canApprove =
    hasWorkspacePermission(workspace.profile, "approvals", "review") ||
    hasWorkspacePermission(workspace.profile, "approvals", "approve") ||
    hasWorkspacePermission(workspace.profile, "approvals", "write") ||
    role === "owner" ||
    role === "admin" ||
    role === "recruiter";

  const [statusFilter, setStatusFilter] = useState<ApprovalStatus | "all">(
    "pending"
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const [dialogApproval, setDialogApproval] =
    useState<ApprovalRequestItem | null>(null);
  const [dialogDecision, setDialogDecision] = useState<"approved" | "rejected">(
    "approved"
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [submittingDecision, setSubmittingDecision] = useState(false);

  const approvalsQuery = useQuery({
    queryKey: phase6QueryKeys.approvals(organizationId, statusFilter),
    queryFn: ({ signal }) =>
      listApprovals(
        { status: statusFilter, page: 1, pageSize: 50 },
        { organizationId, accessToken, signal }
      ),
    enabled: isReady,
    staleTime: 10_000,
  });

  const pendingCountQuery = useQuery({
    queryKey: phase6QueryKeys.approvals(organizationId, "pending-count"),
    queryFn: ({ signal }) =>
      listApprovals(
        { status: "pending", page: 1, pageSize: 1 },
        { organizationId, accessToken, signal }
      ),
    enabled: isReady,
    staleTime: 15_000,
  });

  const detailQuery = useQuery({
    queryKey: phase6QueryKeys.approvalDetail(
      organizationId,
      selectedId ?? "none"
    ),
    queryFn: ({ signal }) =>
      getApprovalDetail(selectedId!, { organizationId, accessToken, signal }),
    enabled: isReady && detailOpen && Boolean(selectedId),
  });

  const approvals = useMemo(
    () => approvalsQuery.data?.items ?? [],
    [approvalsQuery.data]
  );

  const pendingCount = pendingCountQuery.data?.total ?? 0;

  const listFallbackItem = useMemo(
    () => approvals.find((item) => item.id === selectedId) ?? null,
    [approvals, selectedId]
  );

  const openDetail = (item: ApprovalRequestItem) => {
    setSelectedId(item.id);
    setDetailOpen(true);
  };

  const openDecision = (
    item: ApprovalRequestItem,
    decision: "approved" | "rejected"
  ) => {
    setDialogApproval(item);
    setDialogDecision(decision);
    setDialogOpen(true);
  };

  const invalidateApprovals = () => {
    void queryClient.invalidateQueries({
      queryKey: ["approvals", organizationId ?? "none"],
    });
    if (selectedId) {
      void queryClient.invalidateQueries({
        queryKey: phase6QueryKeys.approvalDetail(organizationId, selectedId),
      });
    }
    void queryClient.invalidateQueries({
      queryKey: ["interviews", organizationId ?? "none"],
    });
  };

  const handleConfirmDecision = async (notes: string) => {
    if (!dialogApproval) return;
    setSubmittingDecision(true);
    try {
      const updated = await decideApproval(
        dialogApproval.id,
        dialogDecision === "rejected"
          ? {
              decision: "rejected",
              rejection_reason: notes,
              review_notes: notes,
              expected_payload_hash: dialogApproval.payload_hash ?? undefined,
              expected_action_type: dialogApproval.action_type,
            }
          : {
              decision: "approved",
              review_notes: notes || undefined,
              expected_payload_hash: dialogApproval.payload_hash ?? undefined,
              expected_action_type: dialogApproval.action_type,
            },
        { organizationId, accessToken }
      );

      setDialogOpen(false);
      invalidateApprovals();

      if (updated.status === "failed") {
        toast.error(
          updated.execution_error || "Approval execution failed on the provider."
        );
      } else if (dialogDecision === "approved") {
        toast.success(
          isApprovalDemoOrMock(dialogApproval)
            ? "Approved (demo/mock provider — no external email or invite sent)."
            : "Approved and executed."
        );
      } else {
        toast.success("Approval request rejected.");
      }
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Unable to record approval decision."
      );
    } finally {
      setSubmittingDecision(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex size-8 items-center justify-center rounded-lg bg-hp-accent-soft text-hp-accent-text">
                <ShieldCheck className="size-4" aria-hidden="true" />
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-foreground">
                Approvals
              </h1>
              {pendingCount > 0 ? (
                <Badge
                  variant="outline"
                  className="border-amber-200 bg-amber-50 text-xs text-amber-800 tabular-nums"
                >
                  {pendingCount} pending
                </Badge>
              ) : null}
            </div>
            <p className="text-sm text-muted-foreground">
              Review AI-proposed interviews, outreach, and stage updates before
              execution. Every decision is hash-verified and logged.
            </p>
          </div>

          {!canApprove ? (
            <Badge
              variant="outline"
              className="border-border bg-background text-xs text-muted-foreground"
            >
              Read-only role
            </Badge>
          ) : null}
        </div>

        <Tabs
          value={statusFilter}
          onValueChange={(val) =>
            setStatusFilter(val as ApprovalStatus | "all")
          }
        >
          <TabsList className="h-auto flex-wrap">
            {STATUS_TABS.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value} className="text-xs">
                {tab.label}
                {tab.value === "pending" && pendingCount > 0 ? (
                  <span className="ml-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800 tabular-nums">
                    {pendingCount}
                  </span>
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {approvalsQuery.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-28 w-full rounded-xl" />
            <Skeleton className="h-28 w-full rounded-xl" />
            <Skeleton className="h-28 w-full rounded-xl" />
          </div>
        ) : approvalsQuery.isError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"
          >
            <p className="font-semibold">Unable to load approvals</p>
            <p className="mt-1 text-xs text-red-700">
              {approvalsQuery.error instanceof ApiError
                ? approvalsQuery.error.message
                : "Please try again."}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void approvalsQuery.refetch()}
              className="mt-3 border-red-200 bg-card text-red-700 hover:bg-red-100"
            >
              Retry
            </Button>
          </div>
        ) : approvals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
            <ShieldCheck
              className="mx-auto size-8 text-muted-foreground"
              aria-hidden="true"
            />
            <h2 className="mt-3 text-sm font-semibold text-foreground">
              No {statusFilter === "all" ? "" : statusFilter} approvals
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Consequential actions proposed by the AI Recruiter Assistant pause
              here for human sign-off.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {approvals.map((item) => {
              const statusMeta = getApprovalStatusMeta(item.status);
              const expiryMeta = getExpiryMeta(item.expires_at, item.status);
              const isMock = isApprovalDemoOrMock(item);
              const tz = item.timezone || "UTC";

              return (
                <article
                  key={item.id}
                  className={cn(
                    "flex flex-col gap-3 rounded-xl border bg-card p-4 transition-colors sm:flex-row sm:items-start sm:justify-between",
                    item.status === "pending"
                      ? "border-amber-200/80"
                      : item.status === "failed"
                        ? "border-red-200"
                        : "border-border"
                  )}
                >
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold text-foreground">
                        {formatAction(item.action_type)}
                      </h2>
                      <Badge variant="outline" className={statusMeta.className}>
                        {statusMeta.label}
                      </Badge>
                      {expiryMeta ? (
                        <Badge
                          variant="outline"
                          className={cn(
                            "gap-1 text-xs",
                            expiryMeta.isExpired || expiryMeta.isUrgent
                              ? "border-amber-200 bg-amber-50 text-amber-800"
                              : "border-border bg-background text-muted-foreground"
                          )}
                        >
                          <Clock className="size-3" aria-hidden="true" />
                          {expiryMeta.label}
                        </Badge>
                      ) : null}
                      {isMock ? (
                        <Badge
                          variant="outline"
                          className="gap-1 border-amber-200 bg-amber-50 text-xs text-amber-800"
                        >
                          <Info className="size-3" aria-hidden="true" />
                          Demo / mock
                        </Badge>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        Target:{" "}
                        <strong className="font-medium text-foreground">
                          {item.target_label ?? item.target_entity_type}
                        </strong>
                      </span>
                      {item.job_title ? (
                        <span>
                          Job:{" "}
                          <strong className="font-medium text-foreground">
                            {item.job_title}
                          </strong>
                        </span>
                      ) : null}
                      {item.proposed_start ? (
                        <span className="tabular-nums">
                          {formatDateInTimezone(item.proposed_start, tz)} ({tz})
                        </span>
                      ) : null}
                      {item.recipient ? (
                        <span className="font-mono text-xs">
                          To: {item.recipient}
                        </span>
                      ) : null}
                    </div>

                    {item.rationale ? (
                      <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {item.rationale}
                      </p>
                    ) : null}

                    {item.execution_error ? (
                      <p
                        role="alert"
                        className="flex items-center gap-1.5 text-xs text-red-700"
                      >
                        <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                        {item.execution_error}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openDetail(item)}
                      className="h-8 text-xs"
                    >
                      <Eye className="size-3.5" aria-hidden="true" />
                      Details
                    </Button>

                    {item.status === "pending" && canApprove ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openDecision(item, "rejected")}
                          className="h-8 border-border text-xs text-foreground hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                          Reject
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => openDecision(item, "approved")}
                          className="h-8 bg-hp-accent text-xs text-white hover:bg-hp-accent-hover"
                        >
                          <Check className="size-3.5" aria-hidden="true" />
                          Approve
                        </Button>
                      </>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <ApprovalDetailSheet
        open={detailOpen}
        onOpenChange={setDetailOpen}
        approval={detailQuery.data ?? listFallbackItem}
        loading={detailQuery.isFetching}
        canApprove={canApprove}
        onApproveClick={(item) => openDecision(item, "approved")}
        onRejectClick={(item) => openDecision(item, "rejected")}
      />

      <ApprovalDecisionDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        approval={dialogApproval}
        decision={dialogDecision}
        submitting={submittingDecision}
        onConfirm={(notes) => void handleConfirmDecision(notes)}
      />
    </AppShell>
  );
}
