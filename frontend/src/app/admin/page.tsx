"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

import { AdminTimeSeriesChart } from "@/components/admin/admin-charts";
import { AdminShell } from "@/components/admin/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/hooks/use-workspace";
import { adminQueryKeys, getAdminOverview } from "@/lib/admin-api";
import { ApiError } from "@/lib/api";
import { formatDateInTimezone } from "@/lib/approvals-api";
import { formatPassRatePercent } from "@/lib/evaluations-api";

export default function AdminOverviewPage() {
  const workspace = useWorkspace();
  const accessToken = workspace.session?.access_token;
  const isSuperAdmin = Boolean(
    workspace.user && workspace.profile?.is_super_admin === true
  );

  const overviewQuery = useQuery({
    queryKey: adminQueryKeys.overview(),
    queryFn: ({ signal }) => getAdminOverview({ accessToken, signal }),
    enabled: isSuperAdmin && Boolean(accessToken),
    staleTime: 20_000,
  });

  const data = overviewQuery.data;

  const kpis = data
    ? [
        {
          label: "Total users",
          value: data.total_users.toLocaleString("en-US"),
          context: "Registered accounts",
        },
        {
          label: "Active organizations",
          value: data.active_organizations.toLocaleString("en-US"),
          context: `${data.total_organizations.toLocaleString("en-US")} total`,
        },
        {
          label: "Candidates",
          value: data.total_candidates.toLocaleString("en-US"),
          context: `${data.total_resumes.toLocaleString("en-US")} resumes`,
        },
        {
          label: "Jobs",
          value: data.total_jobs.toLocaleString("en-US"),
          context: "Across all tenants",
        },
        {
          label: "Agent runs",
          value: data.total_agent_runs.toLocaleString("en-US"),
          context: "LangGraph executions",
        },
        {
          label: "Interviews",
          value: data.total_interviews.toLocaleString("en-US"),
          context: "Scheduled records",
        },
        {
          label: "Pending approvals",
          value: data.pending_approvals.toLocaleString("en-US"),
          context: "Awaiting human review",
        },
        {
          label: "Eval pass rate",
          value:
            data.avg_eval_pass_rate == null
              ? "—"
              : formatPassRatePercent(data.avg_eval_pass_rate),
          context:
            data.avg_eval_pass_rate == null
              ? "No evaluation runs yet"
              : "Average across runs",
        },
      ]
    : [];

  return (
    <AdminShell
      title="Platform overview"
      description="Real-time tenant counts, AI usage, evaluation quality, and audit activity across HirePilot AI"
    >
      {overviewQuery.isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-24 rounded-xl" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Skeleton className="h-56 rounded-xl" />
            <Skeleton className="h-56 rounded-xl" />
          </div>
        </div>
      ) : overviewQuery.isError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"
        >
          <p className="font-medium">Unable to load platform overview</p>
          <p className="mt-1 text-xs text-red-700">
            {overviewQuery.error instanceof ApiError
              ? overviewQuery.error.message
              : "Please try again"}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void overviewQuery.refetch()}
            className="mt-3 border-red-200 bg-white text-red-700 hover:bg-red-100"
          >
            Retry
          </Button>
        </div>
      ) : data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {kpis.map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl border border-[#E2E8F0] bg-white p-4"
              >
                <p className="text-xs text-[#667085]">{kpi.label}</p>
                <p className="mt-2 text-2xl font-medium text-[#101828] tabular-nums">
                  {kpi.value}
                </p>
                <p className="mt-1 text-xs text-[#667085] tabular-nums">
                  {kpi.context}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <AdminTimeSeriesChart
              title="User growth"
              subtitle="Daily account registrations recorded across the platform"
              points={data.user_growth}
              accentClass="bg-[#635BFF]"
            />
            <AdminTimeSeriesChart
              title="Organization growth"
              subtitle="Daily tenant workspaces created"
              points={data.org_growth}
              accentClass="bg-[#14B8A6]"
            />
            <AdminTimeSeriesChart
              title="Agent usage"
              subtitle="Daily LangGraph recruiting agent executions"
              points={data.agent_usage}
              accentClass="bg-[#101828]"
            />
            <AdminTimeSeriesChart
              title="Platform activity"
              subtitle="Daily audited actions across platform and workspaces"
              points={data.platform_activity}
              accentClass="bg-[#475467]"
            />
          </div>

          <section
            aria-label="Recent platform activity"
            className="rounded-xl border border-[#E2E8F0] bg-white p-5"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-[#101828]">
                Recent activity
              </h2>
              <Link
                href="/admin/audit-logs"
                className="rounded text-xs font-medium text-[#635BFF] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/40"
              >
                View audit logs
              </Link>
            </div>
            {data.recent_activity.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center text-xs text-[#667085]">
                No audit events recorded yet
              </p>
            ) : (
              <ul className="divide-y divide-[#F1F5F9]">
                {data.recent_activity.slice(0, 10).map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-medium text-[#101828]">
                        {entry.action}
                      </p>
                      <p className="truncate text-[#667085]">
                        {entry.actor_email ?? entry.actor_id ?? "System"} ·{" "}
                        {entry.target_type}
                        {entry.target_id ? ` (${entry.target_id})` : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge
                        variant="outline"
                        className={
                          entry.outcome === "failure" || entry.outcome === "denied"
                            ? "border-red-200 bg-red-50 text-[11px] text-red-700"
                            : "border-[#E2E8F0] bg-[#F8FAFC] text-[11px] text-[#475467]"
                        }
                      >
                        {entry.outcome}
                      </Badge>
                      <span className="font-mono text-[11px] text-[#667085] tabular-nums">
                        {formatDateInTimezone(entry.created_at, "UTC")}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </AdminShell>
  );
}
