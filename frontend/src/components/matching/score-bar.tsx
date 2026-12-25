"use client";

import { Badge } from "@/components/ui/badge";
import { getScoreTone } from "@/lib/matching-api";
import { cn } from "@/lib/utils";

const TONE_CLASSES = {
  high: {
    bar: "bg-[#14B8A6]",
    badge: "border-[#14B8A6]/30 bg-[#14B8A6]/10 text-[#0F766E]",
    text: "text-[#0F766E]",
  },
  medium: {
    bar: "bg-[#635BFF]",
    badge: "border-[#635BFF]/25 bg-[#635BFF]/10 text-[#4F46E5]",
    text: "text-[#4F46E5]",
  },
  low: {
    bar: "bg-[#64748B]",
    badge: "border-[#E2E8F0] bg-[#F8FAFC] text-[#475467]",
    text: "text-[#475467]",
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
            <span className="font-medium text-[#344054]">{label}</span>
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
        className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]"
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
