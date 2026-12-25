"use client";

import Link from "next/link";
import { motion } from "motion/react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardCounts } from "@/lib/schemas";

export function KpiGrid({ counts }: { counts: DashboardCounts }) {
  const avgMatchDisplay =
    counts.avg_match_score !== null && counts.avg_match_score !== undefined
      ? `${counts.avg_match_score.toFixed(1)}%`
      : "—";

  const kpis = [
    {
      label: "Total Candidates",
      value: String(counts.candidates),
      helper: "Tenant-scoped talent profiles",
      href: "/candidates",
      accent: false,
    },
    {
      label: "Active Jobs",
      value: String(counts.active_jobs),
      helper: "Open role requisitions",
      href: "/jobs",
      accent: false,
    },
    {
      label: "Candidates Processed",
      value: String(counts.candidates_processed),
      helper: `${counts.resumes} resume files indexed`,
      href: "/resumes",
      accent: false,
    },
    {
      label: "Avg Match Score",
      value: avgMatchDisplay,
      helper:
        counts.avg_match_score !== null && counts.avg_match_score !== undefined
          ? "Across scored rubric matches"
          : "No scored matches yet",
      href: "/matching",
      accent: false,
    },
    {
      label: "Pending Approvals",
      value: String(counts.pending_approvals),
      helper: "Awaiting human sign-off",
      href: "/approvals",
      accent: true,
    },
    {
      label: "Upcoming Interviews",
      value: String(counts.upcoming_interviews),
      helper: "Scheduled candidate sessions",
      href: "/interviews",
      accent: false,
    },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {kpis.map((kpi, index) => (
        <motion.div
          key={kpi.label}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: 0.24,
            delay: Math.min(index, 5) * 0.04,
            ease: [0.22, 1, 0.36, 1],
          }}
        >
          <Link href={kpi.href} className="block h-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40">
            <Card className="h-full border-border shadow-none transition-colors hover:border-primary/20">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-normal text-muted-foreground">
                  {kpi.label}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div
                  className={
                    kpi.accent && counts.pending_approvals > 0
                      ? "text-3xl font-medium tracking-tight tabular-nums text-hp-accent-text"
                      : "text-3xl font-medium tracking-tight tabular-nums text-foreground"
                  }
                >
                  {kpi.value}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{kpi.helper}</p>
              </CardContent>
            </Card>
          </Link>
        </motion.div>
      ))}
    </div>
  );
}
