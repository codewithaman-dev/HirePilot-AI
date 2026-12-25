"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Save, UserCheck } from "lucide-react";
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
import type { WorkspaceState } from "@/hooks/use-workspace";
import { ApiError, apiClient } from "@/lib/api";
import {
  ORGANIZATION_ROLES,
  profileSettingsFormSchema,
  type ProfileSettingsFormValues,
} from "@/lib/schemas";

export function ProfileTab({ workspace }: { workspace: WorkspaceState }) {
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);

  const profile = workspace.profile;
  const form = useForm<ProfileSettingsFormValues>({
    resolver: zodResolver(profileSettingsFormSchema),
    defaultValues: {
      fullName: profile?.full_name ?? "",
      roleInOrganization: profile?.role_in_organization ?? "",
    },
  });

  useEffect(() => {
    if (profile) {
      form.reset({
        fullName: profile.full_name ?? "",
        roleInOrganization: profile.role_in_organization ?? "",
      });
    }
  }, [profile, form]);

  async function onSubmit(values: ProfileSettingsFormValues) {
    setServerError(null);
    const token = workspace.session?.access_token;
    if (!token) {
      setServerError("Sign in to update your profile settings.");
      return;
    }

    try {
      await apiClient.updateProfileSettings(
        {
          full_name: values.fullName,
          role_in_organization: values.roleInOrganization,
        },
        token
      );
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      await queryClient.invalidateQueries({ queryKey: ["settings", "team"] });
      toast.success("Profile settings updated");
    } catch (error) {
      if (error instanceof ApiError) {
        setServerError(error.message);
        return;
      }
      setServerError("Failed to update profile settings.");
    }
  }

  return (
    <Card>
      <CardHeader className="border-b border-border">
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Personal Profile</CardTitle>
            <CardDescription>
              Manage your display name and functional role inside your organization
            </CardDescription>
          </div>
          <UserCheck className="size-4 text-hp-accent-text" aria-hidden="true" />
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {!workspace.configured ? (
          <p className="text-sm text-muted-foreground">
            Configure Supabase environment variables to manage your user profile.
          </p>
        ) : !workspace.user ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Sign in to view and edit your profile settings.
            </p>
            <Button asChild size="sm" variant="accent">
              <Link href="/login">Sign in</Link>
            </Button>
          </div>
        ) : workspace.needsOnboarding || !profile ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Complete organization onboarding before updating tenant profile settings.
            </p>
            <Button asChild size="sm" variant="accent">
              <Link href="/onboarding">Complete onboarding</Link>
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background p-3.5 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Authenticated email</p>
                <p className="font-medium text-foreground">
                  {profile.email || workspace.user.email}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Workspace access role</p>
                <Badge variant="teal" className="mt-0.5">
                  {formatRoleLabel(profile.role)}
                </Badge>
              </div>
            </div>

            <Separator />

            <form
              onSubmit={form.handleSubmit(onSubmit)}
              className="max-w-lg space-y-4"
              noValidate
            >
              <div className="space-y-1.5">
                <Label htmlFor="settings-fullname">Full name</Label>
                <Input
                  id="settings-fullname"
                  type="text"
                  disabled={form.formState.isSubmitting}
                  aria-invalid={Boolean(form.formState.errors.fullName)}
                  {...form.register("fullName")}
                />
                {form.formState.errors.fullName ? (
                  <p className="text-xs text-red-600">
                    {form.formState.errors.fullName.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-role-in-org">
                  Role in organization
                </Label>
                <Controller
                  control={form.control}
                  name="roleInOrganization"
                  render={({ field }) => {
                    const isKnownOption = ORGANIZATION_ROLES.includes(
                      field.value as (typeof ORGANIZATION_ROLES)[number]
                    );
                    return (
                      <div className="space-y-2">
                        <Select
                          value={isKnownOption ? field.value : undefined}
                          onValueChange={field.onChange}
                          disabled={form.formState.isSubmitting}
                        >
                          <SelectTrigger
                            id="settings-role-in-org"
                            aria-invalid={Boolean(
                              form.formState.errors.roleInOrganization
                            )}
                          >
                            <SelectValue
                              placeholder={
                                field.value || "Select your role in organization"
                              }
                            />
                          </SelectTrigger>
                          <SelectContent>
                            {ORGANIZATION_ROLES.map((role) => (
                              <SelectItem key={role} value={role}>
                                {role}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {!isKnownOption && field.value ? (
                          <p className="text-xs text-muted-foreground">
                            Current role:{" "}
                            <span className="font-medium text-foreground">
                              {field.value}
                            </span>
                          </p>
                        ) : null}
                      </div>
                    );
                  }}
                />
                {form.formState.errors.roleInOrganization ? (
                  <p className="text-xs text-red-600">
                    {form.formState.errors.roleInOrganization.message}
                  </p>
                ) : null}
              </div>

              {serverError ? (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                >
                  {serverError}
                </div>
              ) : null}

              <Button
                type="submit"
                variant="accent"
                disabled={form.formState.isSubmitting}
              >
                {form.formState.isSubmitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Saving profile...
                  </>
                ) : (
                  <>
                    <Save className="size-4" aria-hidden="true" />
                    Save profile
                  </>
                )}
              </Button>
            </form>
          </>
        )}
      </CardContent>
    </Card>
  );
}
