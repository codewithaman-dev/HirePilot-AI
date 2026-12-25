"use client";

import Link from "next/link";
import {
  Briefcase,
  Building2,
  Calendar,
  FileUp,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";

import { formatRoleLabel } from "@/components/dashboard/dashboard-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DASHBOARD_DATE_RANGES,
  type AuthMeResponse,
  type DashboardDateRange,
} from "@/lib/schemas";
import { cn } from "@/lib/utils";

const DATE_RANGE_LABELS: Record<DashboardDateRange, string> = {
  "7d": "Last 7d",
  "30d": "Last 30d",
  "90d": "Last 90d",
  all: "All time",
};

export interface WelcomeHeaderProps {
  profile: AuthMeResponse;
  fallbackName?: string | null;
  dateRange: DashboardDateRange;
  onDateRangeChange: (nextRange: DashboardDateRange) => void;
  isFetching?: boolean;
}

export function WelcomeHeader({
  profile,
  fallbackName,
  dateRange,
  onDateRangeChange,
  isFetching = false,
}: WelcomeHeaderProps) {
  const displayName =
    profile.full_name || fallbackName || profile.email || "Team Member";
  const firstName = displayName.trim().split(/\s+/)[0] || displayName;
  const orgName = profile.organization?.name || "Active Organization";

  return (
    <div className="rounded-xl border border-border bg-white p-5 sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-medium tracking-tight text-foreground sm:text-2xl">
              {orgName}
            </h1>
            <Badge variant="teal">{formatRoleLabel(profile.role)}</Badge>
            {profile.role_in_organization ? (
              <Badge variant="outline">{profile.role_in_organization}</Badge>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground sm:text-sm">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <Building2 className="size-3.5 text-hp-accent-text" aria-hidden="true" />
              {firstName}
            </span>
            {profile.organization?.organization_type ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{profile.organization.organization_type}</span>
              </>
            ) : null}
            {profile.organization?.team_size ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{profile.organization.team_size} team size</span>
              </>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Calendar className="size-3.5 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
          <div
            role="group"
            aria-label="Dashboard date range filter"
            className="inline-flex rounded-lg border border-border bg-background p-0.5"
          >
            {DASHBOARD_DATE_RANGES.map((range) => {
              const active = dateRange === range;
              return (
                <button
                  key={range}
                  type="button"
                  onClick={() => onDateRangeChange(range)}
                  aria-pressed={active}
                  disabled={isFetching && active}
                  className={cn(
                    "cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                    active
                      ? "bg-white text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {DATE_RANGE_LABELS[range]}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <Button asChild size="sm" variant="default">
          <Link href="/jobs">
            <Briefcase className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
            Job Descriptions
          </Link>
        </Button>
        <Button asChild size="sm" variant="outline">
          <Link href="/candidates">
            <Users className="size-3.5" aria-hidden="true" />
            Candidates
          </Link>
        </Button>
        <Button asChild size="sm" variant="outline">
          <Link href="/resumes">
            <FileUp className="size-3.5" aria-hidden="true" />
            Resume Library
          </Link>
        </Button>
        <Button asChild size="sm" variant="outline">
          <Link href="/approvals">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            Approvals
          </Link>
        </Button>
        <Button asChild size="sm" variant="ghost">
          <Link href="/settings">
            <Settings className="size-3.5" aria-hidden="true" />
            Settings
          </Link>
        </Button>
      </div>
    </div>
  );
}
