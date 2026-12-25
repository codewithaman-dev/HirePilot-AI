"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Unlink,
} from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { WorkspaceState } from "@/hooks/use-workspace";
import { ApiError } from "@/lib/api";
import {
  describeCalendarStatus,
  disconnectGoogleCalendar,
  getGoogleCalendarStatus,
  startGoogleCalendarConnect,
} from "@/lib/integrations-api";

const CALLBACK_MESSAGES: Record<string, string> = {
  invalid_state:
    "OAuth session expired or already used. Please try connecting again.",
  access_denied: "Google Calendar permission was declined.",
  missing_refresh_token:
    "Google did not return a refresh token. Please reconnect and approve consent.",
  token_exchange_failed:
    "Could not complete token exchange with Google. Check OAuth credentials.",
  server_config:
    "Server encryption key is invalid or missing. Contact your platform admin.",
  oauth_error: "Google Calendar connection failed. Please try again.",
};

export function IntegrationsTab({ workspace }: { workspace: WorkspaceState }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const orgId = workspace.profile?.organization?.id;
  const accessToken = workspace.session?.access_token;
  const queryKey = ["integrations", "google-calendar", orgId ?? "none"] as const;

  const [connecting, setConnecting] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const statusQuery = useQuery({
    queryKey,
    enabled: Boolean(orgId),
    queryFn: ({ signal }) =>
      getGoogleCalendarStatus({
        accessToken,
        organizationId: orgId,
        signal,
      }),
  });

  useEffect(() => {
    const calendarParam = searchParams.get("calendar");
    if (!calendarParam) return;
    if (calendarParam === "connected") {
      toast.success("Google Calendar connected for this organization.");
      void queryClient.invalidateQueries({
        queryKey: ["integrations", "google-calendar"],
      });
    } else if (calendarParam === "error") {
      const reason = searchParams.get("reason") ?? "oauth_error";
      toast.error(CALLBACK_MESSAGES[reason] ?? CALLBACK_MESSAGES.oauth_error);
    }
    router.replace("/settings?tab=integrations", { scroll: false });
  }, [searchParams, router, queryClient]);

  async function handleConnect() {
    setConnecting(true);
    try {
      const { authorization_url } = await startGoogleCalendarConnect({
        accessToken,
        organizationId: orgId,
      });
      window.location.assign(authorization_url);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "Unable to start Google Calendar authorization.";
      toast.error(msg);
      setConnecting(false);
    }
  }

  async function handleDisconnect() {
    setDisconnecting(true);
    try {
      const result = await disconnectGoogleCalendar({
        accessToken,
        organizationId: orgId,
      });
      toast.success(result.message);
      setDisconnectOpen(false);
      await queryClient.invalidateQueries({ queryKey });
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "Unable to disconnect Google Calendar.";
      toast.error(msg);
    } finally {
      setDisconnecting(false);
    }
  }

  const data = statusQuery.data;
  const view = data ? describeCalendarStatus(data) : null;

  return (
    <div className="space-y-4">
      <Card className="border-slate-200 bg-card">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-background text-foreground">
              <Calendar className="size-4" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base font-semibold text-foreground">
                  Google Calendar
                </CardTitle>
                {view ? (
                  <Badge
                    variant="outline"
                    className={
                      view.tone === "connected"
                        ? "border-teal-200 bg-teal-50 text-teal-800"
                        : view.tone === "warning"
                          ? "border-amber-200 bg-amber-50 text-amber-800"
                          : "border-slate-200 bg-slate-50 text-slate-700"
                    }
                  >
                    {view.label}
                  </Badge>
                ) : null}
              </div>
              <CardDescription className="text-sm text-muted-foreground">
                Per-organization OAuth 2.0 connection for creating approved
                interview events.
              </CardDescription>
            </div>
          </div>

          {data?.can_manage ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {data.connected ||
              data.status === "error" ||
              data.status === "revoked" ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setDisconnectOpen(true)}
                  disabled={disconnecting}
                >
                  <Unlink className="mr-1.5 size-3.5" aria-hidden="true" />
                  Disconnect
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                className="bg-hp-accent text-white hover:bg-hp-accent-hover"
                onClick={handleConnect}
                disabled={connecting || !data.configured}
              >
                {connecting ? (
                  <Loader2
                    className="mr-1.5 size-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <ExternalLink
                    className="mr-1.5 size-3.5"
                    aria-hidden="true"
                  />
                )}
                {data.connected ? "Reconnect" : "Connect Google Calendar"}
              </Button>
            </div>
          ) : null}
        </CardHeader>

        <CardContent className="space-y-4">
          {statusQuery.isLoading ? (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 text-sm text-muted-foreground"
            >
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Checking calendar integration status...
            </div>
          ) : statusQuery.isError ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              <span>Unable to load Google Calendar status.</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void statusQuery.refetch()}
              >
                Retry
              </Button>
            </div>
          ) : data && view ? (
            <>
              <p className="text-sm text-foreground">{view.summary}</p>

              <dl className="grid gap-3 rounded-md border border-slate-200 bg-background p-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs font-medium text-muted-foreground">
                    Connected account
                  </dt>
                  <dd className="mt-0.5 truncate font-medium text-foreground">
                    {data.calendar_email || "None"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-muted-foreground">
                    Calendar ID
                  </dt>
                  <dd className="mt-0.5 truncate font-medium text-foreground">
                    {data.calendar_id || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-muted-foreground">
                    Active mode
                  </dt>
                  <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                    {data.fallback_mode === "oauth"
                      ? "OAuth 2.0 (auto-refresh)"
                      : data.fallback_mode === "env_token"
                        ? "Static env token (dev)"
                        : "Demo mode (local only)"}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck
                    className="size-3.5 text-hp-teal"
                    aria-hidden="true"
                  />
                  Tokens encrypted with Fernet at rest and never sent to
                  browsers.
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2
                    className="size-3.5 text-hp-teal"
                    aria-hidden="true"
                  />
                  Least-privilege scope: calendar.events only.
                </span>
              </div>

              {!data.can_manage ? (
                <p className="text-xs text-muted-foreground">
                  Only organization owners or admins can connect or disconnect
                  Google Calendar.
                </p>
              ) : null}
            </>
          ) : null}
        </CardContent>
      </Card>

      <AlertDialog
        open={disconnectOpen}
        onOpenChange={(open) => {
          if (!disconnecting) setDisconnectOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect Google Calendar?</AlertDialogTitle>
            <AlertDialogDescription>
              This revokes the stored OAuth refresh token with Google and
              removes the connection for your organization. Future interviews
              will save locally in demo mode until reconnected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={disconnecting}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void handleDisconnect();
              }}
              disabled={disconnecting}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              {disconnecting ? "Disconnecting..." : "Disconnect"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
