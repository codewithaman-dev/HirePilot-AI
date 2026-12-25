"use client";

import { useState } from "react";
import { Info, Loader2 } from "lucide-react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { isApprovalDemoOrMock } from "@/lib/approvals-api";
import type { ApprovalRequestItem } from "@/lib/phase6-types";

export interface ApprovalDecisionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  approval: ApprovalRequestItem | null;
  decision: "approved" | "rejected";
  submitting: boolean;
  onConfirm: (notes: string) => void;
}

function formatAction(action: string): string {
  return action.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function ApprovalDecisionBody({
  approval,
  decision,
  submitting,
  onConfirm,
}: {
  approval: ApprovalRequestItem | null;
  decision: "approved" | "rejected";
  submitting: boolean;
  onConfirm: (notes: string) => void;
}) {
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const isReject = decision === "rejected";
  const isMock = approval ? isApprovalDemoOrMock(approval) : false;

  const handleConfirm = () => {
    if (isReject && !notes.trim()) {
      setError("A rejection reason is required.");
      return;
    }
    setError(null);
    onConfirm(notes.trim());
  };

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>
          {isReject ? "Reject approval request?" : "Approve and execute action?"}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {approval
            ? `${formatAction(approval.action_type)}${approval.target_label ? ` for ${approval.target_label}` : ""}.`
            : "Confirm your human-in-the-loop review decision."}
        </AlertDialogDescription>
      </AlertDialogHeader>

      {isMock && !isReject ? (
        <div
          role="note"
          className="flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800"
        >
          <Info className="size-3.5 shrink-0" aria-hidden="true" />
          Demo / mock provider — no external email or calendar invite will be
          sent.
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="approval-decision-notes">
          {isReject ? "Rejection reason (required)" : "Review notes (optional)"}
        </Label>
        <textarea
          id="approval-decision-notes"
          rows={3}
          value={notes}
          onChange={(event) => {
            setNotes(event.target.value);
            if (error) setError(null);
          }}
          placeholder={
            isReject
              ? "Explain why this request is rejected..."
              : "Optional context saved to the audit log..."
          }
          className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none focus-visible:border-hp-accent focus-visible:ring-2 focus-visible:ring-ring/20"
        />
        {error ? (
          <p role="alert" className="text-xs text-red-600">
            {error}
          </p>
        ) : null}
      </div>

      <AlertDialogFooter>
        <AlertDialogCancel disabled={submitting}>Cancel</AlertDialogCancel>
        <Button
          type="button"
          disabled={submitting || (isReject && !notes.trim())}
          onClick={handleConfirm}
          className={
            isReject
              ? "bg-red-600 text-white hover:bg-red-700"
              : "bg-hp-accent text-white hover:bg-hp-accent-hover"
          }
        >
          {submitting ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : null}
          {isReject ? "Confirm reject" : "Confirm approve"}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

export function ApprovalDecisionDialog({
  open,
  onOpenChange,
  approval,
  decision,
  submitting,
  onConfirm,
}: ApprovalDecisionDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        {open ? (
          <ApprovalDecisionBody
            key={`${approval?.id ?? "none"}-${decision}`}
            approval={approval}
            decision={decision}
            submitting={submitting}
            onConfirm={onConfirm}
          />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}
