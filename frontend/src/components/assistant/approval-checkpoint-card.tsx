"use client";

import { useState } from "react";
import {
  Check,
  Info,
  Loader2,
  ShieldAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ApprovalCheckpointItem } from "@/lib/agent-types";
import { ApiError } from "@/lib/api";
import {
  decideApproval,
  getApprovalStatusMeta,
} from "@/lib/approvals-api";
import type { ApprovalStatus } from "@/lib/phase6-types";
import { cn } from "@/lib/utils";

export interface ApprovalCheckpointCardProps {
  approval: ApprovalCheckpointItem;
  canApprove: boolean;
  organizationId?: string;
  accessToken?: string;
  onStatusChange?: (approvalId: string, status: ApprovalStatus) => void;
  className?: string;
}

function formatActionLabel(actionType: string): string {
  return actionType
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatPreviewEntries(
  payload: Record<string, unknown>
): [string, string][] {
  return Object.entries(payload)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .slice(0, 8)
    .map(([key, value]) => [
      key.replace(/_/g, " "),
      typeof value === "string"
        ? value
        : typeof value === "number" || typeof value === "boolean"
          ? String(value)
          : JSON.stringify(value),
    ]);
}

export function ApprovalCheckpointCard({
  approval,
  canApprove,
  organizationId,
  accessToken,
  onStatusChange,
  className,
}: ApprovalCheckpointCardProps) {
  const [status, setStatus] = useState<ApprovalStatus>(approval.status);
  const [submitting, setSubmitting] = useState<"approved" | "rejected" | null>(
    null
  );
  const [rejectingOpen, setRejectingOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveStatus =
    approval.status !== "pending" ? approval.status : status;
  const isPending = effectiveStatus === "pending";
  const badge = getApprovalStatusMeta(effectiveStatus);
  const previewEntries = formatPreviewEntries(approval.payload_preview);

  const handleDecision = async (decision: "approved" | "rejected") => {
    if (!canApprove || !isPending || submitting) return;
    if (decision === "rejected" && !rejectionReason.trim()) {
      setErrorMsg("Enter a rejection reason before rejecting this action.");
      return;
    }

    setSubmitting(decision);
    setErrorMsg(null);
    try {
      const updated = await decideApproval(
        approval.id,
        decision === "rejected"
          ? {
              decision,
              rejection_reason: rejectionReason.trim(),
              review_notes: rejectionReason.trim(),
            }
          : { decision },
        { organizationId, accessToken }
      );
      setStatus(updated.status);
      setRejectingOpen(false);
      setRejectionReason("");
      onStatusChange?.(approval.id, updated.status);
      if (updated.status === "failed") {
        const execErr =
          updated.execution_error || "Action execution failed on the provider.";
        setErrorMsg(execErr);
        toast.error(execErr);
      } else {
        toast.success(
          decision === "approved"
            ? approval.is_mock_provider
              ? "Approved (demo provider — no external email or invite sent)."
              : "Action approved and executed."
            : "Action rejected."
        );
      }
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Unable to submit approval decision.";
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <section
      aria-label={`Approval checkpoint: ${formatActionLabel(approval.action_type)}`}
      className={cn(
        "space-y-3 rounded-lg border p-3.5",
        isPending
          ? "border-amber-200 bg-amber-50/40"
          : effectiveStatus === "failed"
            ? "border-red-200 bg-red-50/40"
            : "border-border bg-background",
        className
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <ShieldAlert
            className={cn(
              "mt-0.5 size-4 shrink-0",
              isPending
                ? "text-amber-600"
                : effectiveStatus === "failed"
                  ? "text-red-600"
                  : "text-muted-foreground"
            )}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground">
              {formatActionLabel(approval.action_type)}
            </p>
            {approval.target_label ? (
              <p className="truncate text-xs text-muted-foreground">
                Target:{" "}
                <span className="font-medium text-foreground">
                  {approval.target_label}
                </span>
              </p>
            ) : null}
          </div>
        </div>

        <Badge
          variant="outline"
          className={cn("h-5 shrink-0 text-xs", badge.className)}
        >
          {badge.label}
        </Badge>
      </div>

      {approval.is_mock_provider ? (
        <div
          role="note"
          className="flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800"
        >
          <Info className="size-3.5 shrink-0" aria-hidden="true" />
          Mock provider — no external email or invite sent
        </div>
      ) : null}

      {approval.rationale ? (
        <p className="text-xs leading-relaxed text-foreground">
          {approval.rationale}
        </p>
      ) : null}

      {previewEntries.length > 0 ? (
        <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 rounded-md border border-border bg-card px-3 py-2 text-xs sm:grid-cols-2">
          {previewEntries.map(([key, value]) => (
            <div key={key} className="min-w-0">
              <dt className="text-muted-foreground">{key}</dt>
              <dd className="break-words font-medium text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {errorMsg ? (
        <p
          role="alert"
          className="rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-700"
        >
          {errorMsg}
        </p>
      ) : null}

      {isPending ? (
        canApprove ? (
          <div className="space-y-2 pt-0.5">
            {rejectingOpen ? (
              <div className="space-y-2 rounded-md border border-red-200 bg-card p-2.5">
                <label
                  htmlFor={`reject-reason-${approval.id}`}
                  className="block text-xs font-medium text-foreground"
                >
                  Rejection reason
                </label>
                <Input
                  id={`reject-reason-${approval.id}`}
                  value={rejectionReason}
                  onChange={(event) => setRejectionReason(event.target.value)}
                  placeholder="Explain why this action is rejected"
                  className="h-8 text-xs"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={submitting !== null || !rejectionReason.trim()}
                    onClick={() => void handleDecision("rejected")}
                    className="h-7 bg-red-600 text-xs text-white hover:bg-red-700"
                  >
                    {submitting === "rejected" ? (
                      <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <X className="size-3" aria-hidden="true" />
                    )}
                    Confirm reject
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={submitting !== null}
                    onClick={() => {
                      setRejectingOpen(false);
                      setRejectionReason("");
                      setErrorMsg(null);
                    }}
                    className="h-7 text-xs"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={submitting !== null}
                  onClick={() => void handleDecision("approved")}
                  className="h-8 bg-hp-accent text-white hover:bg-hp-accent-hover"
                >
                  {submitting === "approved" ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="size-3.5" aria-hidden="true" />
                  )}
                  Approve
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={submitting !== null}
                  onClick={() => {
                    setErrorMsg(null);
                    setRejectingOpen(true);
                  }}
                  className="h-8 border-border text-foreground hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                >
                  <X className="size-3.5" aria-hidden="true" />
                  Reject
                </Button>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Read-only access: recruiter or admin approval is required to decide
            this action.
          </p>
        )
      ) : null}
    </section>
  );
}
