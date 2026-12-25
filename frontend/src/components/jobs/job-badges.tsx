"use client";

import { Badge } from "@/components/ui/badge";
import type { JobStatus } from "@/lib/phase4-types";

const STATUS_CONFIG: Record<
  JobStatus,
  {
    label: string;
    className: string;
    dotClassName: string;
  }
> = {
  open: {
    label: "Active",
    className: "border-hp-teal/30 bg-hp-teal-soft text-hp-teal-text",
    dotClassName: "bg-hp-teal",
  },
  draft: {
    label: "Draft",
    className: "border-border bg-background text-muted-foreground",
    dotClassName: "bg-muted-foreground/60",
  },
  paused: {
    label: "Paused",
    className: "border-amber-200 bg-amber-50 text-amber-800",
    dotClassName: "bg-amber-500",
  },
  closed: {
    label: "Closed",
    className: "border-slate-200 bg-slate-100 text-slate-700",
    dotClassName: "bg-slate-500",
  },
  archived: {
    label: "Archived",
    className: "border-border bg-slate-50 text-muted-foreground",
    dotClassName: "bg-muted-foreground/60",
  },
};

export function formatJobStatusLabel(status: string): string {
  const key = status.toLowerCase() as JobStatus;
  if (key in STATUS_CONFIG) {
    return STATUS_CONFIG[key].label;
  }
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function formatJobDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function JobStatusBadge({ status }: { status: JobStatus | string }) {
  const normalized = (
    status.toLowerCase() === "active" ? "open" : status.toLowerCase()
  ) as JobStatus;
  const config = STATUS_CONFIG[normalized] ?? STATUS_CONFIG.draft;

  return (
    <Badge variant="outline" className={config.className}>
      <span
        className={`size-1.5 rounded-full ${config.dotClassName}`}
        aria-hidden="true"
      />
      {config.label}
    </Badge>
  );
}
