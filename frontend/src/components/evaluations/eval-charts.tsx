"use client";

import { AlertTriangle, Info } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  formatCategoryLabel,
  formatEstimatedCostUsd,
  formatLatencyMs,
  formatPassRatePercent,
  toPercentBarWidth,
  type EvaluationCategoryMetric,
  type EvaluationFailureBucket,
  type EvaluationTrendPoint,
} from "@/lib/evaluations-api";

export function CategoryPerformanceBars({
  metrics,
}: {
  metrics: readonly EvaluationCategoryMetric[];
}) {
  return (
    <section
      aria-label="Category performance"
      className="rounded-xl border border-border bg-card p-5"
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Category performance
          </h2>
          <p className="text-xs text-muted-foreground">
            Aggregated pass rates measured from persisted evaluation cases.
          </p>
        </div>
        <span className="text-xs text-muted-foreground tabular-nums">
          {metrics.length} {metrics.length === 1 ? "category" : "categories"}
        </span>
      </div>

      {metrics.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-background p-6 text-center text-xs text-muted-foreground">
          No category metrics recorded yet. Run an evaluation suite to generate
          results.
        </p>
      ) : (
        <ul className="space-y-3">
          {metrics.map((item) => {
            const width = toPercentBarWidth(item.pass_rate);
            const barColor =
              width >= 90
                ? "bg-hp-teal"
                : width >= 70
                  ? "bg-hp-accent"
                  : "bg-amber-500";
            return (
              <li key={item.category} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-foreground">
                    {formatCategoryLabel(item.category)}
                  </span>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
                    <span>
                      {item.passed_cases}/{item.total_cases} passed
                    </span>
                    {item.avg_latency_ms !== undefined &&
                    item.avg_latency_ms !== null ? (
                      <span className="font-mono">
                        {formatLatencyMs(item.avg_latency_ms)}
                      </span>
                    ) : null}
                    <span className="w-12 text-right font-mono font-semibold text-foreground">
                      {formatPassRatePercent(item.pass_rate)}
                    </span>
                  </div>
                </div>
                <div
                  role="progressbar"
                  aria-label={`${formatCategoryLabel(item.category)} pass rate`}
                  aria-valuenow={Math.round(width)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-2 w-full overflow-hidden rounded-full bg-muted"
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-200 ${barColor}`}
                    style={{ width: `${width}%` }}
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

export function LatencyTrendChart({
  points,
}: {
  points: readonly EvaluationTrendPoint[];
}) {
  const validPoints = points.filter(
    (p): p is EvaluationTrendPoint & { value: number } =>
      typeof p.value === "number" && Number.isFinite(p.value)
  );
  const maxVal = validPoints.reduce((acc, p) => Math.max(acc, p.value), 0);

  return (
    <section
      aria-label="Latency trend"
      className="rounded-xl border border-border bg-card p-5"
    >
      <div className="mb-4">
        <h2 className="text-sm font-semibold text-foreground">Latency trend</h2>
        <p className="text-xs text-muted-foreground">
          Measured wall-clock duration across recent evaluation runs.
        </p>
      </div>

      {validPoints.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-background p-6 text-center text-xs text-muted-foreground">
          No latency measurements available yet.
        </p>
      ) : (
        <div className="space-y-2">
          <div className="flex h-36 items-end gap-2 border-b border-border pb-2">
            {validPoints.slice(-14).map((point) => {
              const heightPct =
                maxVal > 0 ? Math.max(6, Math.round((point.value / maxVal) * 100)) : 6;
              return (
                <div
                  key={point.run_id}
                  className="flex flex-1 flex-col items-center justify-end gap-1 h-full min-w-0"
                  title={`${point.suite_name}: ${formatLatencyMs(point.value)}`}
                >
                  <div
                    className="w-full max-w-[28px] rounded-t bg-hp-accent transition-opacity hover:opacity-85"
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground font-mono tabular-nums">
            <span>Older runs</span>
            <span>Peak: {formatLatencyMs(maxVal)}</span>
            <span>Latest</span>
          </div>
        </div>
      )}
    </section>
  );
}

export function CostTrendChart({
  points,
  telemetryAvailable,
}: {
  points: readonly EvaluationTrendPoint[];
  telemetryAvailable: boolean;
}) {
  const validPoints = points.filter(
    (p): p is EvaluationTrendPoint & { value: number } =>
      p.telemetry_available &&
      typeof p.value === "number" &&
      Number.isFinite(p.value)
  );
  const maxVal = validPoints.reduce((acc, p) => Math.max(acc, p.value), 0);

  return (
    <section
      aria-label="Estimated cost trend"
      className="rounded-xl border border-border bg-card p-5"
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Estimated API cost
          </h2>
          <p className="text-xs text-muted-foreground">
            Reference token estimates reported only when live provider telemetry
            is present.
          </p>
        </div>
        {!telemetryAvailable || validPoints.length === 0 ? (
          <Badge
            variant="outline"
            className="border-amber-200 bg-amber-50 text-xs text-amber-800"
          >
            Telemetry unavailable
          </Badge>
        ) : null}
      </div>

      {!telemetryAvailable || validPoints.length === 0 ? (
        <div
          role="note"
          className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-border bg-background p-6 text-center text-xs text-muted-foreground"
        >
          <Info className="size-4 text-amber-600" aria-hidden="true" />
          <p className="font-medium text-foreground">Telemetry unavailable</p>
          <p className="max-w-xs text-muted-foreground">
            Offline evaluation runs do not call paid model APIs, so token usage
            and USD cost are intentionally omitted rather than estimated as $0.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex h-36 items-end gap-2 border-b border-border pb-2">
            {validPoints.slice(-14).map((point) => {
              const heightPct =
                maxVal > 0 ? Math.max(8, Math.round((point.value / maxVal) * 100)) : 8;
              return (
                <div
                  key={point.run_id}
                  className="flex flex-1 flex-col items-center justify-end gap-1 h-full min-w-0"
                  title={`${point.suite_name}: ${formatEstimatedCostUsd(point.value, true)}`}
                >
                  <div
                    className="w-full max-w-[28px] rounded-t bg-hp-teal transition-opacity hover:opacity-85"
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground font-mono tabular-nums">
            <span>Older runs</span>
            <span>Peak: {formatEstimatedCostUsd(maxVal, true)}</span>
            <span>Latest</span>
          </div>
        </div>
      )}
    </section>
  );
}

export function FailureBreakdownList({
  failures,
}: {
  failures: readonly EvaluationFailureBucket[];
}) {
  return (
    <section
      aria-label="Failure breakdown"
      className="rounded-xl border border-border bg-card p-5"
    >
      <div className="mb-4">
        <h2 className="text-sm font-semibold text-foreground">
          Failure breakdown
        </h2>
        <p className="text-xs text-muted-foreground">
          Failed evaluation cases grouped by category and diagnostic reason.
        </p>
      </div>

      {failures.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-background p-6 text-center text-xs text-muted-foreground">
          No failed evaluation cases recorded.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {failures.map((bucket, idx) => (
            <li
              key={`${bucket.category}-${bucket.reason}-${idx}`}
              className="flex items-start justify-between gap-3 py-2.5 text-xs"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle
                  className="mt-0.5 size-3.5 shrink-0 text-amber-600"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="font-medium text-foreground">
                    {formatCategoryLabel(bucket.category)}
                  </p>
                  <p className="break-words text-muted-foreground">{bucket.reason}</p>
                </div>
              </div>
              <Badge
                variant="outline"
                className="shrink-0 border-red-200 bg-red-50 font-mono text-xs text-red-700 tabular-nums"
              >
                {bucket.count}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
