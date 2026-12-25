"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Lock, ShieldCheck } from "lucide-react";

import { KpiGrid } from "@/components/dashboard/kpi-grid";
import { MatchingActivityCharts } from "@/components/dashboard/matching-activity-charts";
import {
  PendingApprovalsPanel,
  RecentAiActivityFeed,
  UpcomingInterviewsPanel,
} from "@/components/dashboard/operations-panels";
import { PipelineChart } from "@/components/dashboard/pipeline-chart";
import {
  RecentCandidatesCard,
  RecentJobMatchesCard,
} from "@/components/dashboard/recent-tables";
import { WelcomeHeader } from "@/components/dashboard/welcome-header";
import { AppShell } from "@/components/layout/app-shell";
import { DatabaseStatusCard } from "@/components/shared/database-status-card";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { Button } from "@/components/ui/button";
import { useDashboardOverview, useWorkspace } from "@/hooks/use-workspace";
import type { DashboardDateRange } from "@/lib/schemas";

export default function OverviewPage() {
  const workspace = useWorkspace();
  const [dateRange, setDateRange] = useState<DashboardDateRange>("30d");

  const canQueryOverview =
    workspace.configured &&
    Boolean(workspace.session?.access_token) &&
    Boolean(workspace.profile);

  const overviewQuery = useDashboardOverview(canQueryOverview, {
    dateRange,
    accessToken: workspace.session?.access_token,
    userId: workspace.user?.id,
    organizationId: workspace.profile?.organization_id,
  });

  const overview = overviewQuery.data;

  return (
    <AppShell>
      {workspace.authLoading || workspace.profileLoading ? (
        <LoadingSkeleton variant="overview" />
      ) : !workspace.configured ? (
        <div className="space-y-6">
          <EmptyState
            headingAs="h1"
            icon={Lock}
            badge="Configuration Required"
            title="Connect Supabase to activate your workspace overview"
            description="HirePilot AI enforces organization-isolated Row Level Security and JWT authentication across every operational metric. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to frontend/.env.local to sign in and query live overview data."
            highlights={[
              {
                title: "Organization Isolation",
                detail:
                  "All KPI counts, approval queues, and audit logs are strictly scoped to your organization_id.",
              },
              {
                title: "Human Approvals",
                detail:
                  "External actions proposed by AI workflows wait in the approval_requests queue for explicit review.",
              },
              {
                title: "Explainable Audit Trail",
                detail:
                  "Every authentication event, agent run, and state change is written to immutable audit_logs.",
              },
            ]}
            action={
              <div className="flex flex-wrap gap-2.5">
                <Button asChild variant="accent">
                  <Link href="/settings">
                    Check backend health &amp; settings
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </div>
            }
          />
          <DatabaseStatusCard />
        </div>
      ) : !workspace.user ? (
        <div className="space-y-6">
          <EmptyState
            headingAs="h1"
            icon={ShieldCheck}
            badge="Authentication Required"
            title="Sign in to view your workspace overview"
            description="Sign in with your organization account or create a new workspace to inspect candidate counts, pending human approvals, scheduled interviews, and recent AI audit activity."
            highlights={[
              {
                title: "No Fake Data",
                detail:
                  "HirePilot AI displays only verified database counts and audit logs from your authenticated organization.",
              },
              {
                title: "Role-Based Governance",
                detail:
                  "Supports owner, admin, recruiter, hiring manager, and viewer roles enforced at both API and PostgreSQL RLS layers.",
              },
              {
                title: "Workspace Onboarding",
                detail:
                  "Sign up, provision your organization during onboarding, and verify backend connectivity in Settings.",
              },
            ]}
            action={
              <div className="flex flex-wrap gap-2.5">
                <Button asChild variant="accent">
                  <Link href="/login">
                    Sign in
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/signup">Create account</Link>
                </Button>
              </div>
            }
          />
          <DatabaseStatusCard />
        </div>
      ) : workspace.needsOnboarding ? (
        <EmptyState
          headingAs="h1"
          icon={ShieldCheck}
          badge="Onboarding Step"
          title="Create your organization workspace"
          description="Your user account is verified, and the next step is provisioning a tenant workspace. Once created, you will have owner access to manage jobs, candidates, approvals, and audit trails."
          action={
            <Button asChild variant="accent">
              <Link href="/onboarding">
                Provision workspace
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          }
        />
      ) : workspace.isSuspended ? (
        <ErrorState
          title="Organization access suspended"
          message="Your membership in this organization has been suspended. Contact your organization owner or administrator to restore access."
          code="membership_suspended"
        />
      ) : workspace.profileError ? (
        <ErrorState
          title="Unable to verify workspace profile"
          message={workspace.profileError.message}
          code={workspace.profileError.code}
          requestId={workspace.profileError.requestId}
        />
      ) : overviewQuery.isLoading ? (
        <LoadingSkeleton variant="overview" />
      ) : overviewQuery.isError ? (
        <ErrorState
          title="Failed to load dashboard overview"
          message={overviewQuery.error.message}
          code={overviewQuery.error.code}
          requestId={overviewQuery.error.requestId}
          onRetry={() => {
            void overviewQuery.refetch();
          }}
          isRetrying={overviewQuery.isFetching}
        />
      ) : workspace.profile && overview ? (
        <div className="space-y-6">
          <WelcomeHeader
            profile={workspace.profile}
            fallbackName={
              typeof workspace.user.user_metadata?.full_name === "string"
                ? workspace.user.user_metadata.full_name
                : workspace.user.email
            }
            dateRange={dateRange}
            onDateRangeChange={setDateRange}
            isFetching={overviewQuery.isFetching}
          />

          <KpiGrid counts={overview.counts} />

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <PipelineChart breakdown={overview.pipeline_breakdown} />
            </div>
            <div className="lg:col-span-6">
              <MatchingActivityCharts
                matchDistribution={overview.match_distribution}
                activitySeries={overview.activity_series}
              />
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <RecentCandidatesCard candidates={overview.recent_candidates} />
            </div>
            <div className="lg:col-span-5">
              <RecentJobMatchesCard matches={overview.recent_job_matches} />
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <PendingApprovalsPanel
                approvals={overview.pending_approvals}
                totalPending={overview.counts.pending_approvals}
              />
            </div>
            <div className="lg:col-span-4">
              <UpcomingInterviewsPanel
                interviews={overview.upcoming_interviews}
                totalUpcoming={overview.counts.upcoming_interviews}
              />
            </div>
            <div className="lg:col-span-4">
              <RecentAiActivityFeed
                agentRuns={overview.recent_agent_runs}
                auditLogs={overview.recent_audit_logs}
              />
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
