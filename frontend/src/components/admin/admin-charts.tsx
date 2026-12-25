"use client";

import type { AdminTrendPoint } from "@/lib/admin-types";
import { cn } from "@/lib/utils";

export function AdminTimeSeriesChart({
  title,
  subtitle,
  points,
  accentClass = "bg-hp-accent",
}: {
  title: string;
  subtitle: string;
  points: readonly AdminTrendPoint[];
  accentClass?: string;
}) {
  const windowPoints = points.slice(-14);
  const maxVal = windowPoints.reduce((acc, p) => Math.max(acc, p.count), 0);
  const totalVal = windowPoints.reduce((acc, p) => acc + p.count, 0);
  const firstDate = windowPoints[0]?.date ?? "";
  const lastDate = windowPoints[windowPoints.length - 1]?.date ?? "";
  const summaryLabel = `${title}: ${totalVal} total across ${windowPoints.length} days, peak ${maxVal}`;

  return (
    <section
      aria-label={title}
      className="rounded-xl border border-border bg-card p-5"
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-foreground">{title}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
        </div>
        {windowPoints.length > 0 ? (
          <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
            {totalVal.toLocaleString("en-US")} total
          </span>
        ) : null}
      </div>

      {windowPoints.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-background p-6 text-center text-xs text-muted-foreground">
          No recorded activity yet
        </p>
      ) : (
        <div className="space-y-2">
          <div
            role="img"
            aria-label={summaryLabel}
            className="relative flex h-32 items-end gap-1.5 border-b border-border pb-2"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-muted"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-muted"
            />
            {windowPoints.map((point) => {
              const heightPct =
                maxVal > 0 && point.count > 0
                  ? Math.max(8, Math.round((point.count / maxVal) * 100))
                  : 0;
              return (
                <div
                  key={point.date}
                  className="relative z-10 flex h-full min-w-0 flex-1 flex-col items-center justify-end"
                  title={`${point.date}: ${point.count}`}
                >
                  <div
                    className={cn(
                      "w-full max-w-[24px] rounded-t transition-opacity duration-150",
                      heightPct > 0 ? accentClass : "h-0.5 bg-border"
                    )}
                    style={heightPct > 0 ? { height: `${heightPct}%` } : undefined}
                  />
                </div>
              );
            })}
          </div>
          <p className="sr-only">{summaryLabel}</p>
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-muted-foreground tabular-nums">
            <span>{firstDate}</span>
            <span>
              {maxVal === 0
                ? "0 recorded in window"
                : `Peak ${maxVal.toLocaleString("en-US")}`}
            </span>
            <span>{lastDate}</span>
          </div>
        </div>
      )}
    </section>
  );
}

export function AdminBarListChart({
  title,
  subtitle,
  items,
  emptyText = "No data recorded yet",
  accentClass = "bg-hp-teal",
}: {
  title: string;
  subtitle: string;
  items: readonly { label: string; count: number; detail?: string }[];
  emptyText?: string;
  accentClass?: string;
}) {
  const maxVal = items.reduce((acc, item) => Math.max(acc, item.count), 0);

  return (
    <section
      aria-label={title}
      className="rounded-xl border border-border bg-card p-5"
    >
      <div className="mb-4">
        <h2 className="text-sm font-medium text-foreground">{title}</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
      </div>

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-background p-6 text-center text-xs text-muted-foreground">
          {emptyText}
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => {
            const widthPct =
              maxVal > 0 && item.count > 0
                ? Math.max(4, Math.round((item.count / maxVal) * 100))
                : 0;
            return (
              <li key={item.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-mono text-foreground">
                    {item.label}
                  </span>
                  <span className="shrink-0 font-mono text-foreground tabular-nums">
                    {item.count.toLocaleString("en-US")}
                    {item.detail ? (
                      <span className="ml-1.5 font-sans text-xs text-muted-foreground">
                        {item.detail}
                      </span>
                    ) : null}
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={item.label}
                  aria-valuenow={item.count}
                  aria-valuemin={0}
                  aria-valuemax={Math.max(1, maxVal)}
                  className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                >
                  <div
                    className={cn("h-full rounded-full", accentClass)}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
