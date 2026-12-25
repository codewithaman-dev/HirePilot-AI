"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Activity, Building2, Plug, UserCheck, Users } from "lucide-react";

import { AppShell } from "@/components/layout/app-shell";
import { AccountHealthTab } from "@/components/settings/account-health-tab";
import { IntegrationsTab } from "@/components/settings/integrations-tab";
import { OrganizationTab } from "@/components/settings/organization-tab";
import { ProfileTab } from "@/components/settings/profile-tab";
import { TeamRolesTab } from "@/components/settings/team-roles-tab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useWorkspace } from "@/hooks/use-workspace";

const VALID_TABS = new Set([
  "profile",
  "organization",
  "team",
  "integrations",
  "health",
]);

function SettingsContent() {
  const workspace = useWorkspace();
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("tab") ?? "profile";
  const defaultTab = VALID_TABS.has(requestedTab) ? requestedTab : "profile";

  return (
    <Tabs defaultValue={defaultTab} className="space-y-4">
      <TabsList className="h-auto w-full flex-wrap justify-start gap-1 p-1 sm:w-fit">
        <TabsTrigger value="profile" className="gap-1.5">
          <UserCheck className="size-3.5" aria-hidden="true" />
          Profile
        </TabsTrigger>
        <TabsTrigger value="organization" className="gap-1.5">
          <Building2 className="size-3.5" aria-hidden="true" />
          Organization
        </TabsTrigger>
        <TabsTrigger value="team" className="gap-1.5">
          <Users className="size-3.5" aria-hidden="true" />
          Team &amp; Roles
        </TabsTrigger>
        <TabsTrigger value="integrations" className="gap-1.5">
          <Plug className="size-3.5" aria-hidden="true" />
          Integrations
        </TabsTrigger>
        <TabsTrigger value="health" className="gap-1.5">
          <Activity className="size-3.5" aria-hidden="true" />
          Account &amp; Health
        </TabsTrigger>
      </TabsList>

      <TabsContent value="profile">
        <ProfileTab workspace={workspace} />
      </TabsContent>

      <TabsContent value="organization">
        <OrganizationTab workspace={workspace} />
      </TabsContent>

      <TabsContent value="team">
        <TeamRolesTab workspace={workspace} />
      </TabsContent>

      <TabsContent value="integrations">
        <IntegrationsTab workspace={workspace} />
      </TabsContent>

      <TabsContent value="health">
        <AccountHealthTab workspace={workspace} />
      </TabsContent>
    </Tabs>
  );
}

export default function SettingsPage() {
  return (
    <AppShell>
      <div className="space-y-6">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight text-[#101828]">
            Settings
          </h1>
          <p className="text-sm text-[#667085]">
            Manage your profile, organization workspace, role permissions,
            integrations, and service readiness.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="text-sm text-[#667085]">Loading settings...</div>
          }
        >
          <SettingsContent />
        </Suspense>
      </div>
    </AppShell>
  );
}
