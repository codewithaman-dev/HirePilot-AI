"use client";

import { Briefcase, CheckCircle2, Clock3, Target } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import type { JobSummary } from "@/lib/phase4-types";

export interface JobsSummaryCardsProps {
  items: JobSummary[];
  total: number;
}

export function JobsSummaryCards({ items, total }: JobsSummaryCardsProps) {
  const activeCount = items.filter((job) => job.status === "open").length;
  const totalMatches = items.reduce(
    (sum, job) => sum + (job.match_count ?? 0),
    0
  );

  const expValues = items
    .map((job) => job.minimum_experience)
    .filter((value): value is number => typeof value === "number");
  const avgExperience =
    expValues.length > 0
      ? (
          expValues.reduce((sum, value) => sum + value, 0) / expValues.length
        ).toFixed(1)
      : "—";

  const metrics = [
    {
      label: "Matching requisitions",
      value: String(total),
      detail: "Across current filter view",
      icon: Briefcase,
      accent: "text-hp-accent-text bg-hp-accent-soft",
    },
    {
      label: "Active roles in view",
      value: String(activeCount),
      detail: "Open for candidate matching",
      icon: CheckCircle2,
      accent: "text-hp-teal-text bg-hp-teal-soft",
    },
    {
      label: "Avg. min experience",
      value: avgExperience === "—" ? "—" : `${avgExperience} yrs`,
      detail:
        expValues.length > 0
          ? `Across ${expValues.length} specified role${expValues.length === 1 ? "" : "s"}`
          : "No minimum set in view",
      icon: Clock3,
      accent: "text-foreground bg-slate-100",
    },
    {
      label: "Recorded matches",
      value: String(totalMatches),
      detail: "Scored candidates in view",
      icon: Target,
      accent: "text-hp-accent-text bg-hp-accent-soft",
    },
  ];

  return (
    <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
      {metrics.map((metric) => {
        const Icon = metric.icon;
        return (
          <Card key={metric.label} className="gap-0 py-4">
            <CardContent className="flex items-start justify-between gap-3 px-5">
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  {metric.label}
                </p>
                <p className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                  {metric.value}
                </p>
                <p className="text-xs text-muted-foreground">{metric.detail}</p>
              </div>
              <div
                className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${metric.accent}`}
              >
                <Icon className="size-4" aria-hidden="true" />
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
