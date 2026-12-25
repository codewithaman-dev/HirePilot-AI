"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, Loader2, Lock, Save } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { formatRoleLabel } from "@/components/dashboard/dashboard-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  hasWorkspacePermission,
  type WorkspaceState,
} from "@/hooks/use-workspace";
import { ApiError, apiClient } from "@/lib/api";
import {
  ORGANIZATION_TYPES,
  TEAM_SIZES,
  organizationSettingsFormSchema,
  type OrganizationSettingsFormValues,
} from "@/lib/schemas";

export function OrganizationTab({ workspace }: { workspace: WorkspaceState }) {
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);

  const profile = workspace.profile;
  const org = profile?.organization;
  const canEditOrganization = hasWorkspacePermission(profile, "settings", "write");

  const defaultOrgType = ORGANIZATION_TYPES.includes(
    org?.organization_type as (typeof ORGANIZATION_TYPES)[number]
  )
    ? (org?.organization_type as (typeof ORGANIZATION_TYPES)[number])
    : "Startup";

  const defaultTeamSize = TEAM_SIZES.includes(
    org?.team_size as (typeof TEAM_SIZES)[number]
  )
    ? (org?.team_size as (typeof TEAM_SIZES)[number])
    : "1-10";

  const form = useForm<OrganizationSettingsFormValues>({
    resolver: zodResolver(organizationSettingsFormSchema),
    defaultValues: {
      name: org?.name ?? "",
      organizationType: defaultOrgType,
      teamSize: defaultTeamSize,
    },
  });

  useEffect(() => {
    if (org) {
      form.reset({
        name: org.name,
        organizationType: ORGANIZATION_TYPES.includes(
          org.organization_type as (typeof ORGANIZATION_TYPES)[number]
        )
          ? (org.organization_type as (typeof ORGANIZATION_TYPES)[number])
          : "Startup",
        teamSize: TEAM_SIZES.includes(
          org.team_size as (typeof TEAM_SIZES)[number]
        )
          ? (org.team_size as (typeof TEAM_SIZES)[number])
          : "1-10",
      });
    }
  }, [org, form]);

  async function onSubmit(values: OrganizationSettingsFormValues) {
    if (!canEditOrganization) return;
    setServerError(null);
    const token = workspace.session?.access_token;
    if (!token) {
      setServerError("Sign in to update organization settings.");
      return;
    }

    try {
      await apiClient.updateOrganizationSettings(
        {
          name: values.name,
          organization_type: values.organizationType,
          team_size: values.teamSize,
        },
        token
      );
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      toast.success("Organization settings updated");
    } catch (error) {
      if (error instanceof ApiError) {
        setServerError(error.message);
        return;
      }
      setServerError("Failed to update organization settings.");
    }
  }

  return (
    <Card>
      <CardHeader className="border-b border-border">
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Organization Profile</CardTitle>
            <CardDescription>
              Tenant metadata, organization type, and team size
            </CardDescription>
          </div>
          <Building2 className="size-4 text-hp-accent-text" aria-hidden="true" />
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {!workspace.configured || !workspace.user ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Sign in to view your organization configuration.
            </p>
            <Button asChild size="sm" variant="accent">
              <Link href="/login">Sign in</Link>
            </Button>
          </div>
        ) : workspace.needsOnboarding || !profile || !org ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Provision an organization workspace during onboarding first.
            </p>
            <Button asChild size="sm" variant="accent">
              <Link href="/onboarding">Complete onboarding</Link>
            </Button>
          </div>
        ) : (
          <>
            {!canEditOrganization ? (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-foreground"
              >
                <Lock
                  className="mt-0.5 size-4 shrink-0 text-amber-600"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <p className="font-semibold">Read-only organization view</p>
                  <p className="leading-relaxed text-muted-foreground">
                    Your current role is{" "}
                    <span className="font-medium text-foreground">
                      {formatRoleLabel(profile.role)}
                    </span>
                    . Only organization Owners and Admins can edit organization settings.
                  </p>
                </div>
              </div>
            ) : null}

            <div className="grid gap-3 rounded-lg border border-border bg-background p-3.5 text-xs sm:grid-cols-2">
              <div>
                <p className="text-muted-foreground">Organization slug</p>
                <p className="mt-0.5 font-mono font-medium text-foreground">
                  {org.slug}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Organization ID</p>
                <p className="mt-0.5 truncate font-mono text-foreground">
                  {org.id}
                </p>
              </div>
            </div>

            <Separator />

            <form
              onSubmit={form.handleSubmit(onSubmit)}
              className="max-w-lg space-y-4"
              noValidate
            >
              <div className="space-y-1.5">
                <Label htmlFor="settings-org-name">Organization name</Label>
                <Input
                  id="settings-org-name"
                  type="text"
                  disabled={!canEditOrganization || form.formState.isSubmitting}
                  aria-invalid={Boolean(form.formState.errors.name)}
                  {...form.register("name")}
                />
                {form.formState.errors.name ? (
                  <p className="text-xs text-red-600">
                    {form.formState.errors.name.message}
                  </p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="settings-org-type">Organization type</Label>
                  <Controller
                    control={form.control}
                    name="organizationType"
                    render={({ field }) => (
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                        disabled={
                          !canEditOrganization || form.formState.isSubmitting
                        }
                      >
                        <SelectTrigger id="settings-org-type">
                          <SelectValue placeholder="Select type" />
                        </SelectTrigger>
                        <SelectContent>
                          {ORGANIZATION_TYPES.map((type) => (
                            <SelectItem key={type} value={type}>
                              {type}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {form.formState.errors.organizationType ? (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.organizationType.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="settings-team-size">Team size</Label>
                  <Controller
                    control={form.control}
                    name="teamSize"
                    render={({ field }) => (
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                        disabled={
                          !canEditOrganization || form.formState.isSubmitting
                        }
                      >
                        <SelectTrigger id="settings-team-size">
                          <SelectValue placeholder="Select team size" />
                        </SelectTrigger>
                        <SelectContent>
                          {TEAM_SIZES.map((size) => (
                            <SelectItem key={size} value={size}>
                              {size} employees
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {form.formState.errors.teamSize ? (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.teamSize.message}
                    </p>
                  ) : null}
                </div>
              </div>

              {serverError ? (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                >
                  {serverError}
                </div>
              ) : null}

              <div className="flex items-center gap-3">
                <Button
                  type="submit"
                  variant="accent"
                  disabled={!canEditOrganization || form.formState.isSubmitting}
                >
                  {form.formState.isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      Saving changes...
                    </>
                  ) : (
                    <>
                      <Save className="size-4" aria-hidden="true" />
                      Save organization
                    </>
                  )}
                </Button>
                {!canEditOrganization ? (
                  <Badge variant="secondary">Owner / Admin required</Badge>
                ) : null}
              </div>
            </form>
          </>
        )}
      </CardContent>
    </Card>
  );
}
