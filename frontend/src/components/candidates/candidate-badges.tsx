"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  ShieldAlert,
  XCircle,
} from "lucide-react";

import { PIPELINE_STAGE_META } from "@/components/dashboard/dashboard-utils";
import { Badge } from "@/components/ui/badge";
import type { FieldConfidence } from "@/lib/phase3-types";
import { cn } from "@/lib/utils";

export function formatStageLabel(stage?: string | null): string {
  if (!stage) return "New";
  return (
    PIPELINE_STAGE_META[stage]?.label ??
    stage
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ")
  );
}

export function PipelineStageBadge({
  stage,
  className,
}: {
  stage?: string | null;
  className?: string;
}) {
  const key = stage ?? "new";
  const meta = PIPELINE_STAGE_META[key] ?? {
    label: formatStageLabel(key),
    colorClass: "bg-muted-foreground",
    badgeVariant: "secondary" as const,
  };

  return (
    <Badge
      variant={meta.badgeVariant}
      className={cn("gap-1.5 capitalize", className)}
    >
      <span
        className={cn("size-1.5 rounded-full", meta.colorClass)}
        aria-hidden="true"
      />
      {meta.label}
    </Badge>
  );
}

export function ParseStatusBadge({
  status,
  className,
}: {
  status?: string | null;
  className?: string;
}) {
  if (!status) {
    return (
      <Badge variant="outline" className={cn("text-muted-foreground", className)}>
        No resume
      </Badge>
    );
  }

  switch (status) {
    case "parsed":
      return (
        <Badge variant="teal" className={className}>
          <CheckCircle2 className="size-3" aria-hidden="true" />
          Parsed
        </Badge>
      );
    case "processing":
      return (
        <Badge variant="accent" className={className}>
          <Loader2 className="size-3 animate-spin" aria-hidden="true" />
          Processing
        </Badge>
      );
    case "pending":
      return (
        <Badge variant="secondary" className={className}>
          <Clock className="size-3" aria-hidden="true" />
          Pending
        </Badge>
      );
    case "failed":
      return (
        <Badge variant="destructive" className={className}>
          <XCircle className="size-3" aria-hidden="true" />
          Failed
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className={cn("capitalize", className)}>
          {status}
        </Badge>
      );
  }
}

export function ConfidenceIndicatorBadge({
  confidence,
  label,
  className,
}: {
  confidence?: FieldConfidence | null;
  label?: string;
  className?: string;
}) {
  if (!confidence) {
    return null;
  }

  const pct = Math.round(confidence.score * 100);
  const status = confidence.status;

  if (status === "verified") {
    return (
      <span
        title={confidence.note ?? undefined}
        className={cn(
          "inline-flex items-center gap-1 rounded-md border border-hp-teal/30 bg-hp-teal-soft px-2 py-0.5 text-xs font-medium text-hp-teal-text",
          className
        )}
      >
        <CheckCircle2 className="size-3 shrink-0" aria-hidden="true" />
        <span>
          {label ? `${label}: ` : ""}Verified ({pct}%)
        </span>
      </span>
    );
  }

  if (status === "uncertain") {
    return (
      <span
        title={confidence.note ?? undefined}
        className={cn(
          "inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800",
          className
        )}
      >
        <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
        <span>
          {label ? `${label}: ` : ""}Uncertain ({pct}%)
        </span>
      </span>
    );
  }

  return (
    <span
      title={confidence.note ?? undefined}
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground",
        className
      )}
    >
      <HelpCircle className="size-3 shrink-0" aria-hidden="true" />
      <span>
        {label ? `${label}: ` : ""}Missing
      </span>
    </span>
  );
}

export function PromptInjectionBadge({
  flags,
  flagged,
  compact = false,
  className,
}: {
  flags?: string[];
  flagged?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const count = flags?.length ?? 0;
  const isFlagged = Boolean(flagged || count > 0);
  if (!isFlagged) return null;

  return (
    <span
      title={
        count > 0
          ? `Detected suspicious resume text: ${flags?.join(", ")}`
          : "Prompt injection pattern detected on source resume"
      }
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900",
        className
      )}
    >
      <ShieldAlert className="size-3 shrink-0 text-amber-700" aria-hidden="true" />
      {compact
        ? "Injection Flag"
        : `Prompt Injection Warning${count > 0 ? ` (${count})` : ""}`}
    </span>
  );
}

export function getCandidateInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "C";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}
