"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowRight, ShieldAlert } from "lucide-react";

import { useWorkspace } from "@/hooks/use-workspace";
import { ApiError, apiClient, type DashboardCountsResponse } from "@/lib/api";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { TopNav } from "@/components/layout/top-nav";
import { Button } from "@/components/ui/button";

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const workspace = useWorkspace();

  const accessToken = workspace.session?.access_token;
  const userId = workspace.user?.id ?? "anonymous";
  const organizationId = workspace.profile?.organization_id ?? "no-org";

  const canFetchCounts =
    workspace.configured && Boolean(accessToken) && Boolean(workspace.profile);

  const countsQuery = useQuery<DashboardCountsResponse, ApiError>({
    queryKey: ["dashboard", "counts", userId, organizationId],
    queryFn: ({ signal }) =>
      apiClient.getDashboardCounts({ accessToken, signal }),
    enabled: canFetchCounts,
    staleTime: 30_000,
  });

  const pendingApprovalsCount = countsQuery.data?.pending_approvals ?? 0;

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-primary-foreground focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>
      <AppSidebar
        workspaceName={workspace.profile?.organization?.name}
        pendingApprovalsCount={pendingApprovalsCount}
        mobileOpen={mobileOpen}
        onMobileOpenChange={setMobileOpen}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopNav
          workspace={workspace}
          pendingApprovalsCount={pendingApprovalsCount}
          onOpenMobileMenu={() => setMobileOpen(true)}
        />

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-7xl space-y-6">
            {!workspace.configured ? (
              <div
                role="status"
                className="flex flex-col justify-between gap-3 rounded-xl border border-hp-warning/30 bg-hp-warning-soft px-4 py-3 text-sm text-foreground sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle
                    className="mt-0.5 size-4 shrink-0 text-hp-warning-text"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-medium">
                      Supabase environment variables are not configured
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Set{" "}
                      <code className="font-mono text-foreground">
                        NEXT_PUBLIC_SUPABASE_URL
                      </code>{" "}
                      and{" "}
                      <code className="font-mono text-foreground">
                        NEXT_PUBLIC_SUPABASE_ANON_KEY
                      </code>{" "}
                      in{" "}
                      <code className="font-mono text-foreground">
                        frontend/.env.local
                      </code>{" "}
                      to enable authentication and live tenant queries.
                    </p>
                  </div>
                </div>
                <Button asChild size="sm" variant="outline" className="shrink-0">
                  <Link href="/settings">
                    View setup status
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            ) : workspace.needsOnboarding ? (
              <div
                role="status"
                className="flex flex-col justify-between gap-3 rounded-xl border border-hp-accent/25 bg-hp-accent-soft px-4 py-3 text-sm sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-2.5">
                  <ShieldAlert
                    className="mt-0.5 size-4 shrink-0 text-hp-accent-text"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-medium text-foreground">
                      Finish setting up your organization workspace
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Your account is authenticated, but you have not created or joined a tenant workspace yet.
                    </p>
                  </div>
                </div>
                <Button asChild size="sm" variant="accent" className="shrink-0">
                  <Link href="/onboarding">
                    Create workspace
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            ) : null}

            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
