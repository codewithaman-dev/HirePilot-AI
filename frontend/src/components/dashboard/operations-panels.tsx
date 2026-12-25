"use client";

import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Bot,
  CalendarClock,
  CheckCircle2,
  FileClock,
} from "lucide-react";

import { formatShortDateTime } from "@/components/dashboard/dashboard-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  AgentRunSummary,
  AuditLogItem,
  PendingApprovalSummary,
  UpcomingInterviewSummary,
} from "@/lib/schemas";

export function PendingApprovalsPanel({
  approvals,
  totalPending,
}: {
  approvals: PendingApprovalSummary[];
  totalPending: number;
}) {
  return (
    <Card className="h-full">
      <CardHeader className="border-b border-[#E2E8F0]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Pending Approvals</CardTitle>
            <CardDescription>
              Human-in-the-loop sign-off queue
            </CardDescription>
          </div>
          <Badge variant={totalPending > 0 ? "accent" : "secondary"}>
            {totalPending} awaiting
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {approvals.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center">
            <CheckCircle2 className="mx-auto size-5 text-[#14B8A6]" />
            <p className="mt-2 text-sm font-medium text-[#101828]">
              Approval queue is clear
            </p>
            <p className="mt-1 text-xs text-[#667085]">
              No pending AI-proposed outreach, stage changes, or interview invites require review right now.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {approvals.map((approval) => (
              <li
                key={approval.id}
                className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[#101828]">
                    {approval.action_type}
                  </span>
                  <Badge variant="accent">{approval.status}</Badge>
                </div>
                {approval.rationale ? (
                  <p className="mt-1 text-xs leading-relaxed text-[#667085]">
                    {approval.rationale}
                  </p>
                ) : null}
                <p className="mt-2 text-[11px] text-[#667085]">
                  Created {formatShortDateTime(approval.created_at)}
                </p>
              </li>
            ))}
          </ul>
        )}

        <Button asChild variant="outline" size="sm" className="w-full">
          <Link href="/approvals">
            Open Approvals module
            <ArrowRight className="size-3.5" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

export function UpcomingInterviewsPanel({
  interviews,
  totalUpcoming,
}: {
  interviews: UpcomingInterviewSummary[];
  totalUpcoming: number;
}) {
  return (
    <Card className="h-full">
      <CardHeader className="border-b border-[#E2E8F0]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Upcoming Interviews</CardTitle>
            <CardDescription>
              Approved candidate interview schedule
            </CardDescription>
          </div>
          <Badge variant={totalUpcoming > 0 ? "teal" : "secondary"}>
            {totalUpcoming} scheduled
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {interviews.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center">
            <CalendarClock className="mx-auto size-5 text-[#667085]" />
            <p className="mt-2 text-sm font-medium text-[#101828]">
              No upcoming interviews scheduled
            </p>
            <p className="mt-1 text-xs text-[#667085]">
              Approved interview invitations and panel sessions will appear here.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#E2E8F0]">
            {interviews.map((interview) => (
              <li
                key={interview.id}
                className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#101828]">
                    {interview.interview_type || "Interview session"}
                  </p>
                  <p className="truncate text-xs text-[#667085]">
                    {interview.candidate_name ||
                      `Ref ${interview.id.slice(0, 8)}`}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <Badge variant="teal">{interview.status}</Badge>
                  <p className="mt-1 text-xs text-[#667085]">
                    {formatShortDateTime(interview.scheduled_start)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}

        <Button asChild variant="outline" size="sm" className="w-full">
          <Link href="/interviews">
            Manage interviews
            <ArrowRight className="size-3.5" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

export function RecentAiActivityFeed({
  agentRuns,
  auditLogs,
}: {
  agentRuns: AgentRunSummary[];
  auditLogs: AuditLogItem[];
}) {
  return (
    <Card className="h-full">
      <CardHeader className="border-b border-[#E2E8F0]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">
              Recent AI &amp; Audit Activity
            </CardTitle>
            <CardDescription>
              Combined feed of LangGraph agent executions and immutable audit logs
            </CardDescription>
          </div>
          <Badge variant="teal">
            <Activity className="size-3" aria-hidden="true" />
            Live Tenant Log
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="all">
          <TabsList>
            <TabsTrigger value="all">
              Combined ({agentRuns.length + auditLogs.length})
            </TabsTrigger>
            <TabsTrigger value="agents">
              AI Runs ({agentRuns.length})
            </TabsTrigger>
            <TabsTrigger value="audit">
              Audit Logs ({auditLogs.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="all" className="pt-2">
            {agentRuns.length === 0 && auditLogs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center">
                <FileClock className="mx-auto size-5 text-[#667085]" />
                <p className="mt-2 text-sm font-medium text-[#101828]">
                  No activity recorded in this window
                </p>
                <p className="mt-1 text-xs text-[#667085]">
                  Workspace settings updates, candidate actions, and AI runs appear here automatically.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[#E2E8F0]">
                {[
                  ...agentRuns.map((run) => ({
                    kind: "agent" as const,
                    id: `agent-${run.id}`,
                    title: run.workflow_name,
                    badge: run.status,
                    detail:
                      run.output_summary ||
                      (run.latency_ms !== null && run.latency_ms !== undefined
                        ? `Latency: ${run.latency_ms} ms`
                        : "AI workflow execution"),
                    created_at: run.created_at,
                  })),
                  ...auditLogs.map((log) => ({
                    kind: "audit" as const,
                    id: `audit-${log.id}`,
                    title: log.action,
                    badge: log.entity_type,
                    detail: `Actor type: ${log.actor_type}`,
                    created_at: log.created_at,
                  })),
                ]
                  .sort(
                    (a, b) =>
                      new Date(b.created_at).getTime() -
                      new Date(a.created_at).getTime()
                  )
                  .slice(0, 8)
                  .map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-1"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={
                              entry.kind === "audit"
                                ? "truncate font-mono text-xs font-semibold text-[#101828]"
                                : "truncate text-sm font-medium text-[#101828]"
                            }
                          >
                            {entry.title}
                          </span>
                          <Badge
                            variant={
                              entry.kind === "agent" ? "accent" : "secondary"
                            }
                          >
                            {entry.badge}
                          </Badge>
                        </div>
                        <p className="line-clamp-1 text-xs text-[#667085]">
                          {entry.detail}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs text-[#667085]">
                        {formatShortDateTime(entry.created_at)}
                      </span>
                    </li>
                  ))}
              </ul>
            )}
          </TabsContent>

          <TabsContent value="agents" className="pt-2">
            {agentRuns.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center">
                <Bot className="mx-auto size-5 text-[#667085]" />
                <p className="mt-2 text-sm font-medium text-[#101828]">
                  No AI workflow runs recorded yet
                </p>
                <p className="mt-1 text-xs text-[#667085]">
                  Resume extraction, rubric matching, and assistant executions are logged here with latency and status.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[#E2E8F0]">
                {agentRuns.map((run) => (
                  <li
                    key={run.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-1"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-[#101828]">
                          {run.workflow_name}
                        </span>
                        <Badge variant="outline">{run.status}</Badge>
                      </div>
                      {run.output_summary ? (
                        <p className="line-clamp-2 text-xs text-[#667085]">
                          {run.output_summary}
                        </p>
                      ) : null}
                    </div>
                    <div className="shrink-0 text-right text-xs text-[#667085]">
                      <p>{formatShortDateTime(run.created_at)}</p>
                      {run.latency_ms !== null &&
                      run.latency_ms !== undefined ? (
                        <p className="font-mono text-[11px]">
                          {run.latency_ms} ms
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>

          <TabsContent value="audit" className="pt-2">
            {auditLogs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center">
                <p className="text-sm font-medium text-[#101828]">
                  No audit log entries yet
                </p>
                <p className="mt-1 text-xs text-[#667085]">
                  Actions such as workspace onboarding, settings updates, and approval decisions appear here automatically.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[#E2E8F0]">
                {auditLogs.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-1"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-mono text-xs font-semibold text-[#101828]">
                          {item.action}
                        </span>
                        <Badge variant="secondary">{item.entity_type}</Badge>
                      </div>
                      <p className="text-xs text-[#667085]">
                        Actor type: {item.actor_type}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-[#667085]">
                      {formatShortDateTime(item.created_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
