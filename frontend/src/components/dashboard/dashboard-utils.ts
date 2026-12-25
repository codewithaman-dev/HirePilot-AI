export function formatShortDateTime(iso?: string | null): string {
  if (!iso) return "Unscheduled";
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatShortDate(iso?: string | null): string {
  if (!iso) return "—";
  try {
    const parsed = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
    }).format(parsed);
  } catch {
    return iso;
  }
}

export const PIPELINE_STAGE_META: Record<
  string,
  { label: string; colorClass: string; badgeVariant: "default" | "accent" | "teal" | "secondary" | "destructive" | "outline" }
> = {
  new: {
    label: "New",
    colorClass: "bg-muted-foreground",
    badgeVariant: "secondary",
  },
  parsed: {
    label: "Parsed",
    colorClass: "bg-hp-info",
    badgeVariant: "outline",
  },
  matched: {
    label: "Matched",
    colorClass: "bg-hp-accent",
    badgeVariant: "accent",
  },
  interviewing: {
    label: "Interviewing",
    colorClass: "bg-hp-teal",
    badgeVariant: "teal",
  },
  offer: {
    label: "Offer",
    colorClass: "bg-hp-warning",
    badgeVariant: "outline",
  },
  hired: {
    label: "Hired",
    colorClass: "bg-hp-success",
    badgeVariant: "teal",
  },
  rejected: {
    label: "Rejected",
    colorClass: "bg-hp-error",
    badgeVariant: "destructive",
  },
};

import type { ActivitySeriesPoint } from "@/lib/schemas";

export interface AggregatedActivityBar {
  label: string;
  startDate: string;
  endDate: string;
  candidates: number;
  matches: number;
  agent_runs: number;
  total: number;
}

export function aggregateActivitySeries(
  series: ActivitySeriesPoint[]
): AggregatedActivityBar[] {
  if (series.length === 0) return [];
  if (series.length <= 31) {
    return series.map((point) => ({
      label: formatShortDate(point.date),
      startDate: point.date,
      endDate: point.date,
      candidates: point.candidates,
      matches: point.matches,
      agent_runs: point.agent_runs,
      total: point.candidates + point.matches + point.agent_runs,
    }));
  }

  const maxBins = 18;
  const bucketSize = Math.max(7, Math.ceil(series.length / maxBins));
  const bins: AggregatedActivityBar[] = [];
  for (let i = 0; i < series.length; i += bucketSize) {
    const slice = series.slice(i, i + bucketSize);
    const startDate = slice[0].date;
    const endDate = slice[slice.length - 1].date;
    const candidates = slice.reduce((sum, point) => sum + point.candidates, 0);
    const matches = slice.reduce((sum, point) => sum + point.matches, 0);
    const agent_runs = slice.reduce((sum, point) => sum + point.agent_runs, 0);
    bins.push({
      label:
        startDate === endDate
          ? formatShortDate(startDate)
          : `${formatShortDate(startDate)} – ${formatShortDate(endDate)}`,
      startDate,
      endDate,
      candidates,
      matches,
      agent_runs,
      total: candidates + matches + agent_runs,
    });
  }
  return bins;
}

export function formatRoleLabel(role?: string | null): string {
  if (!role) return "Viewer";
  return role
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
