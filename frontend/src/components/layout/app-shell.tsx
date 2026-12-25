"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, ShieldAlert } from "lucide-react";

import { useDashboardOverview, useWorkspace } from "@/hooks/use-workspace";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { TopNav } from "@/components/layout/top-nav";
import { Button } from "@/components/ui/button";

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const workspace = useWorkspace();

  const canFetchOverview =
    workspace.configured &&
    Boolean(workspace.session?.access_token) &&
    Boolean(workspace.profile);

  const overviewQuery = useDashboardOverview(canFetchOverview, {
    accessToken: workspace.session?.access_token,
    userId: workspace.user?.id,
    organizationId: workspace.profile?.organization_id,
  });

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-[#101828]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[#101828] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-[#635BFF]"
      >
        Skip to main content
      </a>
      <AppSidebar
        workspaceName={workspace.profile?.organization?.name}
        pendingApprovalsCount={overviewQuery.data?.counts.pending_approvals ?? 0}
        mobileOpen={mobileOpen}
        onMobileOpenChange={setMobileOpen}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopNav
          workspace={workspace}
          overview={overviewQuery.data}
          onOpenMobileMenu={() => setMobileOpen(true)}
        />

        <main id="main-content" tabIndex={-1} className="flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl space-y-6">
            {!workspace.configured ? (
              <div
                role="status"
                className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-[#101828] sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle
                    className="mt-0.5 size-4 shrink-0 text-amber-600"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-medium">
                      Supabase environment variables are not configured
                    </p>
                    <p className="text-xs text-[#667085]">
                      Set{" "}
                      <code className="font-mono text-[#101828]">
                        NEXT_PUBLIC_SUPABASE_URL
                      </code>{" "}
                      and{" "}
                      <code className="font-mono text-[#101828]">
                        NEXT_PUBLIC_SUPABASE_ANON_KEY
                      </code>{" "}
                      in <code className="font-mono text-[#101828]">frontend/.env.local</code>{" "}
                      to enable authentication and live tenant queries.
                    </p>
                  </div>
                </div>
                <Button asChild size="sm" variant="outline" className="shrink-0">
                  <Link href="/settings">
                    View setup status
                    <ArrowRight className="size-3.5" />
                  </Link>
                </Button>
              </div>
            ) : workspace.needsOnboarding ? (
              <div
                role="status"
                className="flex flex-col justify-between gap-3 rounded-xl border border-[#635BFF]/25 bg-[#635BFF]/5 px-4 py-3 text-sm sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-2.5">
                  <ShieldAlert
                    className="mt-0.5 size-4 shrink-0 text-[#635BFF]"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-medium text-[#101828]">
                      Finish setting up your organization workspace
                    </p>
                    <p className="text-xs text-[#667085]">
                      Your account is authenticated, but you have not created or joined a tenant workspace yet.
                    </p>
                  </div>
                </div>
                <Button asChild size="sm" variant="accent" className="shrink-0">
                  <Link href="/onboarding">
                    Create workspace
                    <ArrowRight className="size-3.5" />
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
