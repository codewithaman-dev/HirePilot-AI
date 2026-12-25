"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { BarChart3, Target } from "lucide-react";

import {
  aggregateActivitySeries,
  formatShortDate,
  type AggregatedActivityBar,
} from "@/components/dashboard/dashboard-utils";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type {
  ActivitySeriesPoint,
  MatchDistributionItem,
} from "@/lib/schemas";
import { cn } from "@/lib/utils";

const SCORE_BUCKETS = ["0-49", "50-69", "70-84", "85-100"] as const;

const BUCKET_COLORS: Record<string, string> = {
  "0-49": "bg-muted-foreground/60",
  "50-69": "bg-hp-warning",
  "70-84": "bg-hp-accent",
  "85-100": "bg-hp-teal",
};

export function MatchingActivityCharts({
  matchDistribution,
  activitySeries,
}: {
  matchDistribution: MatchDistributionItem[];
  activitySeries: ActivitySeriesPoint[];
}) {
  const [selectedBar, setSelectedBar] =
    useState<AggregatedActivityBar | null>(null);

  const bucketMap = new Map<string, number>();
  for (const item of matchDistribution) {
    bucketMap.set(item.bucket, item.count);
  }
  const normalizedBuckets = SCORE_BUCKETS.map((bucket) => ({
    bucket,
    count: bucketMap.get(bucket) ?? 0,
  }));
  const totalMatches = normalizedBuckets.reduce((sum, b) => sum + b.count, 0);
  const maxBucketCount = Math.max(
    ...normalizedBuckets.map((b) => b.count),
    1
  );

  const activityBars = aggregateActivitySeries(activitySeries);
  const totalActivityEvents = activityBars.reduce(
    (sum, bar) => sum + bar.total,
    0
  );
  const maxBarTotal = Math.max(...activityBars.map((bar) => bar.total), 1);
  const isBucketed = activitySeries.length > 31;

  return (
    <Card className="h-full">
      <CardHeader className="border-b border-border">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">
              Job Matching &amp; Recent Activity
            </CardTitle>
            <CardDescription>
              Rubric score distribution and workspace activity volume
            </CardDescription>
          </div>
          <Badge variant="teal">{totalMatches} matches</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Target className="size-3.5 text-hp-accent-text" aria-hidden="true" />
              Match score buckets
            </span>
            <span className="tabular-nums">{totalMatches} scored</span>
          </div>

          {totalMatches === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-background p-4 text-center">
              <p className="text-xs font-medium text-foreground">
                No match scores recorded in this window
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Score buckets (0-49, 50-69, 70-84, 85-100) populate once candidates are evaluated against job rubrics.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-3 pt-1">
              {normalizedBuckets.map((item, idx) => {
                const barHeightPct = Math.max(
                  Math.round((item.count / maxBucketCount) * 100),
                  item.count > 0 ? 12 : 4
                );
                return (
                  <div
                    key={item.bucket}
                    className="flex flex-col items-center gap-1.5"
                  >
                    <span className="font-mono text-xs font-semibold text-foreground">
                      {item.count}
                    </span>
                    <div className="flex h-24 w-full items-end rounded-md bg-background p-1.5">
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${barHeightPct}%` }}
                        transition={{
                          duration: 0.35,
                          delay: idx * 0.05,
                          ease: "easeOut",
                        }}
                        className={cn(
                          "w-full rounded-sm",
                          BUCKET_COLORS[item.bucket] ?? "bg-hp-accent"
                        )}
                      />
                    </div>
                    <span className="text-xs font-medium text-muted-foreground">
                      {item.bucket}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-3 border-t border-border pt-4">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <BarChart3 className="size-3.5 text-hp-teal-text" aria-hidden="true" />
              {isBucketed
                ? `Activity timeline (${activitySeries.length}d · weekly bins)`
                : `Daily activity (${activitySeries.length || 0}d)`}
            </span>
            <span className="tabular-nums">{totalActivityEvents} events</span>
          </div>

          {activityBars.length === 0 || totalActivityEvents === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-background p-4 text-center">
              <p className="text-xs font-medium text-foreground">
                No activity events in selected range
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                New candidates, rubric matches, and AI runs will appear as activity bars.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex h-24 items-end gap-1 rounded-lg border border-border bg-background p-2.5">
                {activityBars.map((bar, idx) => {
                  const heightPct = Math.max(
                    Math.round((bar.total / maxBarTotal) * 100),
                    bar.total > 0 ? 12 : 4
                  );
                  const isSelected =
                    selectedBar?.startDate === bar.startDate &&
                    selectedBar?.endDate === bar.endDate;
                  return (
                    <button
                      key={`${bar.startDate}-${bar.endDate}`}
                      type="button"
                      onClick={() => setSelectedBar(isSelected ? null : bar)}
                      title={`${bar.label}: ${bar.total} events`}
                      className="group flex h-full flex-1 cursor-pointer flex-col items-center justify-end gap-1"
                    >
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${heightPct}%` }}
                        transition={{
                          duration: 0.3,
                          delay: idx * 0.015,
                          ease: "easeOut",
                        }}
                        className={cn(
                          "w-full rounded-xs transition-colors",
                          isSelected
                            ? "bg-primary"
                            : bar.total > 0
                              ? "bg-hp-accent group-hover:bg-hp-accent-hover"
                              : "bg-border"
                        )}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>{formatShortDate(activityBars[0]?.startDate)}</span>
                {selectedBar ? (
                  <span className="font-medium text-foreground">
                    {selectedBar.label}: {selectedBar.candidates} candidates ·{" "}
                    {selectedBar.matches} matches · {selectedBar.agent_runs}{" "}
                    AI runs
                  </span>
                ) : (
                  <span>Click a bar to inspect activity breakdown</span>
                )}
                <span>
                  {formatShortDate(
                    activityBars[activityBars.length - 1]?.endDate
                  )}
                </span>
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
