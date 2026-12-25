"use client";

import { Badge } from "@/components/ui/badge";
import { getScoreTone } from "@/lib/matching-api";
import { cn } from "@/lib/utils";

const TONE_CLASSES = {
  high: {
    bar: "bg-hp-teal",
    badge: "border-hp-teal/30 bg-hp-teal-soft text-hp-teal-text",
    text: "text-hp-teal-text",
  },
  medium: {
    bar: "bg-hp-accent",
    badge: "border-hp-accent/25 bg-hp-accent-soft text-hp-accent-text",
    text: "text-hp-accent-text",
  },
  low: {
    bar: "bg-muted-foreground",
    badge: "border-border bg-background text-muted-foreground",
    text: "text-muted-foreground",
  },
} as const;

export function ScoreBadge({
  score,
  className,
}: {
  score: number;
  className?: string;
}) {
  const tone = TONE_CLASSES[getScoreTone(score)];
  return (
    <Badge
      variant="outline"
      className={cn("font-semibold tabular-nums", tone.badge, className)}
    >
      {score.toFixed(1)} / 100
    </Badge>
  );
}

export function ScoreBar({
  score,
  label,
  showValue = true,
  className,
}: {
  score: number;
  label?: string;
  showValue?: boolean;
  className?: string;
}) {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(score) ? score : 0));
  const tone = TONE_CLASSES[getScoreTone(clamped)];

  return (
    <div className={cn("space-y-1.5", className)}>
      {label || showValue ? (
        <div className="flex items-center justify-between gap-2 text-xs">
          {label ? (
            <span className="font-medium text-foreground">{label}</span>
          ) : (
            <span />
          )}
          {showValue ? (
            <span className={cn("font-semibold tabular-nums", tone.text)}>
              {clamped.toFixed(1)}%
            </span>
          ) : null}
        </div>
      ) : null}
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-border"
        role="progressbar"
        aria-valuenow={Math.round(clamped)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label ? `${label} score` : "Rubric alignment score"}
      >
        <div
          className={cn("h-full rounded-full transition-[width] duration-300", tone.bar)}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
