"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Save, XCircle } from "lucide-react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/hooks/use-workspace";
import {
  adminQueryKeys,
  getAdminSettings,
  updateAdminSettings,
} from "@/lib/admin-api";
import type { AdminPlatformSettingsResponse } from "@/lib/admin-types";
import { ApiError } from "@/lib/api";

function SettingsForm({
  initial,
  accessToken,
  onSaved,
}: {
  initial: AdminPlatformSettingsResponse;
  accessToken?: string;
  onSaved: () => void;
}) {
  const [platformName, setPlatformName] = useState(initial.platform_name);
  const [brandingSubtitle, setBrandingSubtitle] = useState(
    initial.branding_subtitle
  );
  const [maintenanceMode, setMaintenanceMode] = useState(
    initial.maintenance_mode
  );
  const [featureFlags, setFeatureFlags] = useState<Record<string, boolean>>(
    initial.feature_flags
  );
  const [saving, setSaving] = useState(false);

  const isDirty =
    platformName !== initial.platform_name ||
    brandingSubtitle !== initial.branding_subtitle ||
    maintenanceMode !== initial.maintenance_mode ||
    Object.keys(featureFlags).some(
      (key) => featureFlags[key] !== initial.feature_flags[key]
    );

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await updateAdminSettings(
        {
          platform_name: platformName.trim(),
          branding_subtitle: brandingSubtitle.trim(),
          maintenance_mode: maintenanceMode,
          feature_flags: featureFlags,
        },
        { accessToken }
      );
      toast.success("Platform settings saved");
      onSaved();
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Unable to save platform settings"
      );
    } finally {
      setSaving(false);
    }
  };

  const integrationEntries = Object.entries(initial.integrations);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="space-y-5 rounded-xl border border-border bg-card p-5 lg:col-span-2"
      >
        <div className="space-y-1 border-b border-border pb-3">
          <h2 className="text-sm font-semibold text-foreground">
            Branding &amp; operations
          </h2>
          <p className="text-xs text-muted-foreground">
            Changes are audited in platform_audit_logs. Secrets are never
            stored or displayed here.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="platform-name">Platform name</Label>
            <Input
              id="platform-name"
              value={platformName}
              onChange={(e) => setPlatformName(e.target.value)}
              minLength={2}
              maxLength={80}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="branding-subtitle">Branding subtitle</Label>
            <Input
              id="branding-subtitle"
              value={brandingSubtitle}
              onChange={(e) => setBrandingSubtitle(e.target.value)}
              minLength={2}
              maxLength={80}
              required
            />
          </div>
        </div>

        <div className="flex min-h-11 items-center justify-between gap-4 rounded-lg border border-border bg-background px-4 py-3">
          <label htmlFor="maintenance-mode" className="cursor-pointer">
            <p className="text-xs font-medium text-foreground">
              Maintenance mode
            </p>
            <p className="text-xs text-muted-foreground">
              Marks the platform as undergoing maintenance for workspace users.
            </p>
          </label>
          <input
            id="maintenance-mode"
            type="checkbox"
            checked={maintenanceMode}
            onChange={(e) => setMaintenanceMode(e.target.checked)}
            className="size-5 shrink-0 cursor-pointer accent-hp-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 md:size-4"
          />
        </div>

        <div className="space-y-2.5">
          <h3 className="text-xs font-medium text-foreground">Feature flags</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {Object.entries(featureFlags).map(([flag, enabled]) => {
              const flagId = `feature-flag-${flag}`;
              const labelText = flag.replace(/_/g, " ");
              return (
                <div
                  key={flag}
                  className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border px-3.5 py-2.5 text-xs"
                >
                  <label
                    htmlFor={flagId}
                    className="cursor-pointer font-medium text-foreground"
                  >
                    {labelText.charAt(0).toUpperCase() + labelText.slice(1)}
                  </label>
                  <input
                    id={flagId}
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) =>
                      setFeatureFlags((prev) => ({
                        ...prev,
                        [flag]: e.target.checked,
                      }))
                    }
                    className="size-5 shrink-0 cursor-pointer accent-hp-teal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hp-teal/40 md:size-4"
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end border-t border-border pt-4">
          <Button type="submit" variant="accent" disabled={saving || !isDirty}>
            {saving ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-4" aria-hidden="true" />
            )}
            Save settings
          </Button>
        </div>
      </form>

      <section
        aria-label="Integration readiness"
        className="space-y-3 rounded-xl border border-border bg-card p-5"
      >
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Integration status
          </h2>
          <p className="text-xs text-muted-foreground">
            Read-only configuration flags (zero secrets exposed).
          </p>
        </div>

        {integrationEntries.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No integration flags reported.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {integrationEntries.map(([name, configured]) => (
              <li
                key={name}
                className="flex items-center justify-between gap-2 py-2.5 text-xs"
              >
                <span className="font-medium capitalize text-foreground">
                  {name.replace(/_/g, " ")}
                </span>
                <Badge
                  variant={configured ? "teal" : "secondary"}
                  className="gap-1"
                >
                  {configured ? (
                    <CheckCircle2 className="size-3" aria-hidden="true" />
                  ) : (
                    <XCircle className="size-3" aria-hidden="true" />
                  )}
                  {configured ? "Configured" : "Not configured"}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function AdminSettingsPage() {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  const accessToken = workspace.session?.access_token;
  const isSuperAdmin = Boolean(
    workspace.user && workspace.profile?.is_super_admin === true
  );

  const settingsQuery = useQuery({
    queryKey: adminQueryKeys.settings(),
    queryFn: ({ signal }) => getAdminSettings({ accessToken, signal }),
    enabled: isSuperAdmin && Boolean(accessToken),
    staleTime: 15_000,
  });

  return (
    <AdminShell
      title="System settings"
      description="Manage non-secret platform branding, maintenance mode, feature flags, and read-only integration readiness"
    >
      {settingsQuery.isLoading ? (
        <Skeleton className="h-72 rounded-xl" />
      ) : settingsQuery.isError ? (
        <div
          role="alert"
          className="rounded-xl border border-hp-error/30 bg-hp-error-soft p-5 text-sm text-hp-error-text"
        >
          <p className="font-medium">Unable to load system settings</p>
          <p className="mt-1 text-xs">
            {settingsQuery.error instanceof ApiError
              ? settingsQuery.error.message
              : "Please try again"}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void settingsQuery.refetch()}
            className="mt-3"
          >
            Retry
          </Button>
        </div>
      ) : settingsQuery.data ? (
        <SettingsForm
          key={settingsQuery.data.updated_at ?? "default"}
          initial={settingsQuery.data}
          accessToken={accessToken}
          onSaved={() =>
            void queryClient.invalidateQueries({
              queryKey: adminQueryKeys.settings(),
            })
          }
        />
      ) : null}
    </AdminShell>
  );
}
