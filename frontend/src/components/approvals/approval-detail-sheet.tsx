"use client";

import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  History,
  Info,
  Loader2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  formatDateInTimezone,
  getApprovalStatusMeta,
  getExpiryMeta,
  isApprovalDemoOrMock,
} from "@/lib/approvals-api";
import type { ApprovalRequestItem } from "@/lib/phase6-types";
import { cn } from "@/lib/utils";

export interface ApprovalDetailSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  approval: ApprovalRequestItem | null;
  loading?: boolean;
  canApprove: boolean;
  onApproveClick: (approval: ApprovalRequestItem) => void;
  onRejectClick: (approval: ApprovalRequestItem) => void;
}

function formatAction(action: string): string {
  return action.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatEntries(record: Record<string, unknown>): [string, string][] {
  return Object.entries(record)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => [
      key.replace(/_/g, " "),
      typeof value === "string"
        ? value
        : typeof value === "number" || typeof value === "boolean"
          ? String(value)
          : JSON.stringify(value),
    ]);
}

export function ApprovalDetailSheet({
  open,
  onOpenChange,
  approval,
  loading = false,
  canApprove,
  onApproveClick,
  onRejectClick,
}: ApprovalDetailSheetProps) {
  const tz = approval?.timezone || "UTC";
  const statusMeta = approval ? getApprovalStatusMeta(approval.status) : null;
  const expiryMeta = approval
    ? getExpiryMeta(approval.expires_at, approval.status)
    : null;
  const isMock = approval ? isApprovalDemoOrMock(approval) : false;
  const payloadEntries = approval ? formatEntries(approval.payload) : [];
  const executionEntries = approval
    ? formatEntries(approval.execution_result)
    : [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col p-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border px-5 py-4">
          <SheetTitle className="text-base text-foreground">
            {approval ? formatAction(approval.action_type) : "Approval details"}
          </SheetTitle>
          <SheetDescription>
            Inspect payload, expiry, execution outcome, and immutable audit
            trail before deciding.
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="flex-1 min-h-0">
          {loading && !approval ? (
            <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
              Loading approval details...
            </div>
          ) : approval ? (
            <div className="space-y-5 p-5">
              <div className="flex flex-wrap items-center gap-2">
                {statusMeta ? (
                  <Badge variant="outline" className={statusMeta.className}>
                    {statusMeta.label}
                  </Badge>
                ) : null}
                {expiryMeta ? (
                  <Badge
                    variant="outline"
                    className={cn(
                      "gap-1",
                      expiryMeta.isExpired || expiryMeta.isUrgent
                        ? "border-amber-200 bg-amber-50 text-amber-800"
                        : "border-border bg-background text-muted-foreground"
                    )}
                  >
                    <Clock className="size-3" aria-hidden="true" />
                    {expiryMeta.label}
                  </Badge>
                ) : null}
                {loading ? (
                  <Loader2
                    className="size-3.5 animate-spin text-muted-foreground"
                    aria-hidden="true"
                  />
                ) : null}
              </div>

              {isMock ? (
                <div
                  role="note"
                  className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800"
                >
                  <Info className="size-4 shrink-0" aria-hidden="true" />
                  Demo / mock provider — no external email or calendar invite
                  sent.
                </div>
              ) : null}

              <dl className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-background p-3.5 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Target</dt>
                  <dd className="font-medium text-foreground">
                    {approval.target_label ?? approval.target_entity_type}
                  </dd>
                </div>
                {approval.job_title ? (
                  <div>
                    <dt className="text-muted-foreground">Job</dt>
                    <dd className="font-medium text-foreground">
                      {approval.job_title}
                    </dd>
                  </div>
                ) : null}
                {approval.recipient ? (
                  <div className="sm:col-span-2">
                    <dt className="text-muted-foreground">Recipient</dt>
                    <dd className="break-words font-mono text-foreground">
                      {approval.recipient}
                    </dd>
                  </div>
                ) : null}
                {approval.proposed_start ? (
                  <div className="sm:col-span-2">
                    <dt className="text-muted-foreground">Proposed time ({tz})</dt>
                    <dd className="font-medium text-foreground">
                      {formatDateInTimezone(approval.proposed_start, tz)}
                      {approval.proposed_end
                        ? ` – ${formatDateInTimezone(approval.proposed_end, tz)}`
                        : ""}
                    </dd>
                  </div>
                ) : null}
                {approval.requester_name ? (
                  <div>
                    <dt className="text-muted-foreground">Requested by</dt>
                    <dd className="text-foreground">{approval.requester_name}</dd>
                  </div>
                ) : null}
                {approval.reviewer_name ? (
                  <div>
                    <dt className="text-muted-foreground">Reviewed by</dt>
                    <dd className="text-foreground">{approval.reviewer_name}</dd>
                  </div>
                ) : null}
                {approval.payload_hash ? (
                  <div className="sm:col-span-2">
                    <dt className="text-muted-foreground">Payload SHA-256</dt>
                    <dd className="flex items-center gap-1.5">
                      <span
                        title={approval.payload_hash}
                        className="truncate font-mono text-xs text-muted-foreground"
                      >
                        {approval.payload_hash}
                      </span>
                      <button
                        type="button"
                        aria-label="Copy payload SHA-256 hash"
                        onClick={() => {
                          if (!approval.payload_hash || typeof navigator === "undefined" || !navigator.clipboard) return;
                          void navigator.clipboard
                            .writeText(approval.payload_hash)
                            .then(() => toast.success("Payload hash copied."))
                            .catch(() => toast.error("Unable to copy hash."));
                        }}
                        className="inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-border/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                      >
                        <Copy className="size-3.5" aria-hidden="true" />
                      </button>
                    </dd>
                  </div>
                ) : null}
              </dl>

              {approval.rationale ? (
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-foreground">
                    Rationale
                  </h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {approval.rationale}
                  </p>
                </div>
              ) : null}

              {approval.review_notes || approval.rejection_reason ? (
                <div className="space-y-1 rounded-lg border border-border bg-card p-3">
                  <h3 className="text-xs font-semibold text-foreground">
                    {approval.status === "rejected"
                      ? "Rejection reason"
                      : "Review notes"}
                  </h3>
                  <p className="text-xs text-foreground">
                    {approval.rejection_reason ?? approval.review_notes}
                  </p>
                </div>
              ) : null}

              {approval.execution_error ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">Execution failed</p>
                    <p>{approval.execution_error}</p>
                  </div>
                </div>
              ) : null}

              {executionEntries.length > 0 ? (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-foreground">
                    Execution result
                  </h3>
                  <dl className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-card p-3 text-xs sm:grid-cols-2">
                    {executionEntries.map(([key, value]) => (
                      <div key={key} className="min-w-0">
                        <dt className="text-muted-foreground">{key}</dt>
                        <dd className="break-words font-mono text-xs text-foreground">
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ) : null}

              {payloadEntries.length > 0 ? (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-foreground">
                    Payload preview
                  </h3>
                  <dl className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-card p-3 text-xs sm:grid-cols-2">
                    {payloadEntries.map(([key, value]) => (
                      <div key={key} className="min-w-0">
                        <dt className="text-muted-foreground">{key}</dt>
                        <dd className="break-words font-mono text-xs text-foreground">
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ) : null}

              <div className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <History className="size-3.5 text-hp-accent-text" aria-hidden="true" />
                  Audit history
                </h3>
                {approval.audit_history.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No audit entries recorded yet.
                  </p>
                ) : (
                  <ol className="space-y-2 border-l border-border pl-3.5">
                    {approval.audit_history.map((entry, index) => (
                      <li
                        key={entry.id ?? `${entry.action}-${index}`}
                        className="relative space-y-0.5 text-xs"
                      >
                        <span
                          aria-hidden="true"
                          className="absolute -left-[18px] top-1.5 size-2 rounded-full border border-white bg-hp-accent"
                        />
                        <p className="font-medium text-foreground">
                          {entry.action}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {entry.actor_name ?? entry.actor_type ?? "System"}
                          {entry.created_at
                            ? ` · ${formatDateInTimezone(entry.created_at, tz)}`
                            : ""}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          ) : null}
        </ScrollArea>

        {approval && approval.status === "pending" ? (
          <div className="border-t border-border bg-background px-5 py-3.5">
            {canApprove ? (
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onRejectClick(approval)}
                  className="border-border text-foreground hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                >
                  <X className="size-4" aria-hidden="true" />
                  Reject
                </Button>
                <Button
                  type="button"
                  onClick={() => onApproveClick(approval)}
                  className="bg-hp-accent text-white hover:bg-hp-accent-hover"
                >
                  <Check className="size-4" aria-hidden="true" />
                  Approve
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Read-only access: recruiter or admin approval is required to
                decide this request.
              </p>
            )}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
