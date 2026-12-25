import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type StatusTone =
  | "success"
  | "warning"
  | "error"
  | "info"
  | "neutral"
  | "accent"
  | "teal";

const TONE_BADGE_VARIANT: Record<
  StatusTone,
  "success" | "warning" | "destructive" | "info" | "secondary" | "accent" | "teal"
> = {
  success: "success",
  warning: "warning",
  error: "destructive",
  info: "info",
  neutral: "secondary",
  accent: "accent",
  teal: "teal",
};

const TONE_DOT_CLASS: Record<StatusTone, string> = {
  success: "bg-hp-success",
  warning: "bg-hp-warning",
  error: "bg-hp-error",
  info: "bg-hp-info",
  neutral: "bg-muted-foreground",
  accent: "bg-hp-accent",
  teal: "bg-hp-teal",
};

export interface StatusBadgeProps {
  status: StatusTone;
  label: ReactNode;
  showDot?: boolean;
  className?: string;
}

export function StatusBadge({
  status,
  label,
  showDot = false,
  className,
}: StatusBadgeProps) {
  return (
    <Badge
      variant={TONE_BADGE_VARIANT[status]}
      className={cn("inline-flex items-center gap-1.5", className)}
    >
      {showDot ? (
        <span
          aria-hidden="true"
          className={cn("size-1.5 shrink-0 rounded-full", TONE_DOT_CLASS[status])}
        />
      ) : null}
      {label}
    </Badge>
  );
}
