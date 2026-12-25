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
        className="space-y-5 rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-2"
      >
        <div className="space-y-1 border-b border-[#E2E8F0] pb-3">
          <h2 className="text-sm font-semibold text-[#101828]">
            Branding & operations
          </h2>
          <p className="text-xs text-[#667085]">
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

        <div className="flex items-center justify-between gap-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
          <label htmlFor="maintenance-mode" className="cursor-pointer">
            <p className="text-xs font-medium text-[#101828]">
              Maintenance mode
            </p>
            <p className="text-xs text-[#667085]">
              Marks the platform as undergoing maintenance for workspace users.
            </p>
          </label>
          <input
            id="maintenance-mode"
            type="checkbox"
            checked={maintenanceMode}
            onChange={(e) => setMaintenanceMode(e.target.checked)}
            className="size-4 shrink-0 cursor-pointer accent-[#635BFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/40"
          />
        </div>

        <div className="space-y-2.5">
          <h3 className="text-xs font-medium text-[#101828]">Feature flags</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {Object.entries(featureFlags).map(([flag, enabled]) => {
              const flagId = `feature-flag-${flag}`;
              const labelText = flag.replace(/_/g, " ");
              return (
                <div
                  key={flag}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] px-3.5 py-2.5 text-xs"
                >
                  <label
                    htmlFor={flagId}
                    className="cursor-pointer font-medium text-[#1D2939]"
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
                    className="size-4 shrink-0 cursor-pointer accent-[#14B8A6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14B8A6]/40"
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end border-t border-[#E2E8F0] pt-4">
          <Button
            type="submit"
            disabled={saving || !isDirty}
            className="bg-[#635BFF] text-white hover:bg-[#5248E5]"
          >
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
        className="space-y-3 rounded-xl border border-[#E2E8F0] bg-white p-5"
      >
        <div>
          <h2 className="text-sm font-semibold text-[#101828]">
            Integration status
          </h2>
          <p className="text-xs text-[#667085]">
            Read-only configuration flags (zero secrets exposed).
          </p>
        </div>

        {integrationEntries.length === 0 ? (
          <p className="text-xs text-[#667085]">No integration flags reported.</p>
        ) : (
          <ul className="divide-y divide-[#F1F5F9]">
            {integrationEntries.map(([name, configured]) => (
              <li
                key={name}
                className="flex items-center justify-between gap-2 py-2.5 text-xs"
              >
                <span className="font-medium capitalize text-[#101828]">
                  {name.replace(/_/g, " ")}
                </span>
                <Badge
                  variant="outline"
                  className={
                    configured
                      ? "gap-1 border-[#14B8A6]/30 bg-[#14B8A6]/10 text-[11px] text-[#0F766E]"
                      : "gap-1 border-[#E2E8F0] bg-[#F8FAFC] text-[11px] text-[#667085]"
                  }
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
          className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"
        >
          <p className="font-medium">Unable to load system settings</p>
          <p className="mt-1 text-xs text-red-700">
            {settingsQuery.error instanceof ApiError
              ? settingsQuery.error.message
              : "Please try again"}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void settingsQuery.refetch()}
            className="mt-3 border-red-200 bg-white text-red-700 hover:bg-red-100"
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
