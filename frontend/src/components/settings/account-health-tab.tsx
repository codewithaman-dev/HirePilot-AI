"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";

import { DatabaseStatusCard } from "@/components/shared/database-status-card";
import { ErrorState } from "@/components/shared/error-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useBackendHealth, type WorkspaceState } from "@/hooks/use-workspace";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const GOVERNANCE_POLICIES = [
  {
    title: "Explainability & Evidence Citations",
    badge: "Mandatory",
    description:
      "Every candidate match score is accompanied by structured rubric breakdowns, explicit resume chunk citations, and model limitations.",
  },
  {
    title: "No Protected Attributes in Scoring",
    badge: "Enforced",
    description:
      "Candidate profiles and scoring pipelines exclude age, race, gender, religion, marital status, and disability from storage and ranking.",
  },
  {
    title: "Human-in-the-Loop Approval Enforcement",
    badge: "HITL Gate",
    description:
      "Consequential actions such as interview invitations or stage transitions require explicit human approval via approval_requests before execution.",
  },
  {
    title: "Untrusted Resume Sandboxing & Audit Trail",
    badge: "Zero Trust",
    description:
      "Uploaded PDF/DOCX/TXT files undergo extension, magic-byte, and size checks plus prompt-injection sanitization and immutable audit_logs tracking.",
  },
];

function statusBadgeVariant(
  status?: string
): "teal" | "accent" | "destructive" | "secondary" {
  if (status === "ok" || status === "ready") return "teal";
  if (status === "degraded") return "destructive";
  if (status === "unconfigured") return "secondary";
  return "accent";
}

export function AccountHealthTab({ workspace }: { workspace: WorkspaceState }) {
  const router = useRouter();
  const healthQuery = useBackendHealth();
  const [sendingReset, setSendingReset] = useState(false);

  const userEmail = workspace.profile?.email || workspace.user?.email || null;

  async function handleSendPasswordReset() {
    if (!userEmail) return;
    const supabase = createClient();
    if (!supabase) return;

    setSendingReset(true);
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=/reset-password`;
      const { error } = await supabase.auth.resetPasswordForEmail(userEmail, {
        redirectTo,
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(`Password reset email sent to ${userEmail}`);
    } finally {
      setSendingReset(false);
    }
  }

  async function handleSignOut() {
    await workspace.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="border-b border-border">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  Account Security &amp; Session
                </CardTitle>
                <CardDescription>
                  Password management and active session controls
                </CardDescription>
              </div>
              <KeyRound className="size-4 text-hp-accent-text" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {!workspace.configured ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 text-xs leading-relaxed text-foreground">
                Supabase authentication is not configured in{" "}
                <code className="font-mono">frontend/.env.local</code>.
              </div>
            ) : !workspace.user ? (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  No active user session. Sign in to manage password recovery and session settings.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="accent">
                    <Link href="/login">Sign in</Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link href="/forgot-password">Forgot password</Link>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-lg border border-border bg-background p-3.5 text-sm">
                  <p className="text-xs text-muted-foreground">Signed in as</p>
                  <p className="mt-0.5 font-medium text-foreground">
                    {userEmail}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <Button asChild size="sm" variant="outline">
                    <Link href="/reset-password">
                      <KeyRound className="size-3.5" aria-hidden="true" />
                      Change password
                    </Link>
                  </Button>
                  {userEmail ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void handleSendPasswordReset();
                      }}
                      disabled={sendingReset}
                    >
                      {sendingReset ? (
                        <>
                          <Loader2
                            className="size-3.5 animate-spin"
                            aria-hidden="true"
                          />
                          Sending email...
                        </>
                      ) : (
                        "Email reset link"
                      )}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={() => {
                      void handleSignOut();
                    }}
                  >
                    <LogOut className="size-3.5" aria-hidden="true" />
                    Sign out
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-border">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  Backend API &amp; Dependency Health
                </CardTitle>
                <CardDescription>
                  Live check against{" "}
                  <code className="font-mono text-xs">{env.apiUrl}/health</code>
                </CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  void healthQuery.refetch();
                }}
                disabled={healthQuery.isFetching}
              >
                <RefreshCw
                  className={cn(
                    "size-3.5",
                    healthQuery.isFetching && "animate-spin"
                  )}
                  aria-hidden="true"
                />
                Refresh
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {healthQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">
                Checking FastAPI backend readiness...
              </p>
            ) : healthQuery.isError ? (
              <ErrorState
                title="Backend /health unreachable"
                message={healthQuery.error.message}
                code={healthQuery.error.code}
                onRetry={() => {
                  void healthQuery.refetch();
                }}
                isRetrying={healthQuery.isFetching}
              />
            ) : healthQuery.data ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background p-3.5">
                  <div className="flex items-center gap-2.5">
                    <Activity className="size-4 text-hp-teal" />
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {healthQuery.data.service}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        v{healthQuery.data.version} ·{" "}
                        {healthQuery.data.environment}
                      </p>
                    </div>
                  </div>
                  <Badge variant={statusBadgeVariant(healthQuery.data.status)}>
                    {healthQuery.data.status.toUpperCase()}
                  </Badge>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">
                    Dependencies
                  </p>
                  <div className="divide-y divide-border rounded-lg border border-border">
                    {Object.entries(healthQuery.data.dependencies).map(
                      ([name, dep]) => (
                        <div
                          key={name}
                          className="flex items-center justify-between px-3.5 py-2.5 text-sm"
                        >
                          <div className="flex items-center gap-2">
                            <CheckCircle2
                              className={cn(
                                "size-4",
                                dep.status === "ready"
                                  ? "text-hp-teal"
                                  : "text-muted-foreground"
                              )}
                            />
                            <span className="font-medium capitalize text-foreground">
                              {name}
                            </span>
                          </div>
                          <Badge variant={statusBadgeVariant(dep.status)}>
                            {dep.status}
                          </Badge>
                        </div>
                      )
                    )}
                  </div>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <DatabaseStatusCard />

      <Card>
        <CardHeader className="border-b border-border">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                AI Safety &amp; Governance Policy
              </CardTitle>
              <CardDescription>
                Architectural controls enforced across the HirePilot AI platform
              </CardDescription>
            </div>
            <Badge variant="accent">
              <ShieldCheck className="size-3" />
              SOC-Ready Controls
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            {GOVERNANCE_POLICIES.map((policy) => (
              <div
                key={policy.title}
                className="rounded-lg border border-border bg-background p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {policy.badge === "HITL Gate" ? (
                      <UserCheck className="size-4 text-hp-accent-text" />
                    ) : (
                      <Lock className="size-4 text-hp-teal" />
                    )}
                    <h3 className="text-sm font-semibold text-foreground">
                      {policy.title}
                    </h3>
                  </div>
                  <Badge variant="outline">{policy.badge}</Badge>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {policy.description}
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
