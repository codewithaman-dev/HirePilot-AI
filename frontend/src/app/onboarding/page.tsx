"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, Loader2, ShieldAlert } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { ErrorState } from "@/components/shared/error-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useWorkspace } from "@/hooks/use-workspace";
import { ApiError, apiClient } from "@/lib/api";
import {
  ORGANIZATION_ROLES,
  ORGANIZATION_TYPES,
  TEAM_SIZES,
  onboardingFormSchema,
  type OnboardingFormValues,
} from "@/lib/schemas";

export default function OnboardingPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const workspace = useWorkspace();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<OnboardingFormValues>({
    resolver: zodResolver(onboardingFormSchema),
    defaultValues: {
      fullName: "",
      organizationName: "",
      organizationType: undefined,
      roleInOrganization: "",
      teamSize: undefined,
      slug: "",
    },
  });

  useEffect(() => {
    const metadataName = workspace.user?.user_metadata?.full_name;
    if (
      typeof metadataName === "string" &&
      metadataName &&
      !form.getValues("fullName")
    ) {
      form.setValue("fullName", metadataName);
    }
  }, [workspace.user, form]);

  useEffect(() => {
    if (workspace.profile && workspace.profile.onboarding_completed !== false) {
      router.replace("/dashboard");
    }
  }, [workspace.profile, router]);

  async function onSubmit(values: OnboardingFormValues) {
    setServerError(null);
    const token = workspace.session?.access_token;
    if (!token) {
      setServerError("Sign in first before creating an organization workspace.");
      return;
    }

    try {
      const result = await apiClient.bootstrapOrganization(
        {
          organization_name: values.organizationName,
          full_name: values.fullName,
          organization_type: values.organizationType,
          role_in_organization: values.roleInOrganization,
          team_size: values.teamSize,
          slug: values.slug || undefined,
        },
        token
      );

      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      await queryClient.invalidateQueries({
        queryKey: ["dashboard", "overview"],
      });

      toast.success(
        result.already_existed
          ? `Connected to existing organization "${result.organization.name}"`
          : `Organization "${result.organization.name}" created`
      );
      router.replace("/dashboard");
    } catch (error) {
      if (error instanceof ApiError) {
        setServerError(error.message);
        return;
      }
      setServerError("Failed to create organization workspace. Please try again.");
    }
  }

  return (
    <AuthCardShell
      title="Set up your organization"
      description="Create an isolated organization workspace for candidates, job rubrics, and audited AI workflows."
    >
      {workspace.authLoading || workspace.profileLoading ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin text-hp-accent" />
          Checking workspace status...
        </div>
      ) : !workspace.configured ? (
        <p className="text-sm text-muted-foreground">
          Configure Supabase environment variables above to continue onboarding.
        </p>
      ) : !workspace.user ? (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Sign in with your account before provisioning an organization workspace.
          </p>
          <Button asChild variant="accent" className="w-full">
            <Link href="/login">Go to sign in</Link>
          </Button>
        </div>
      ) : workspace.isSuspended ? (
        <div
          role="alert"
          className="space-y-4 rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-800"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-red-600" />
            <div className="space-y-1">
              <p className="font-semibold text-red-900">
                Organization access suspended
              </p>
              <p className="leading-relaxed">
                Your membership in this organization is currently suspended. Contact your organization owner or administrator to restore access.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => {
              void workspace.signOut().then(() => {
                router.replace("/login");
              });
            }}
          >
            Sign out
          </Button>
        </div>
      ) : workspace.profileError ? (
        <ErrorState
          title="Unable to verify workspace profile"
          message={workspace.profileError.message}
          code={workspace.profileError.code}
          requestId={workspace.profileError.requestId}
        />
      ) : workspace.profile ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-background p-4">
            <div className="flex items-center gap-2.5">
              <Building2 className="size-4 text-hp-accent" />
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {workspace.profile.organization?.name || "Active Organization"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Role: {workspace.profile.role} · Redirecting to dashboard...
                </p>
              </div>
            </div>
          </div>
          <Button asChild variant="accent" className="w-full">
            <Link href="/dashboard">Open workspace overview</Link>
          </Button>
        </div>
      ) : (
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-4"
          noValidate
        >
          <div className="space-y-1.5">
            <Label htmlFor="onboarding-fullname">Your full name</Label>
            <Input
              id="onboarding-fullname"
              type="text"
              placeholder="Alex Rivera"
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
            <Label htmlFor="onboarding-organization">
              Organization / company name
            </Label>
            <Input
              id="onboarding-organization"
              type="text"
              placeholder="Acme Talent Operations"
              disabled={form.formState.isSubmitting}
              aria-invalid={Boolean(form.formState.errors.organizationName)}
              {...form.register("organizationName")}
            />
            {form.formState.errors.organizationName ? (
              <p className="text-xs text-red-600">
                {form.formState.errors.organizationName.message}
              </p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="onboarding-org-type">Organization type</Label>
              <Controller
                control={form.control}
                name="organizationType"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={form.formState.isSubmitting}
                  >
                    <SelectTrigger
                      id="onboarding-org-type"
                      aria-invalid={Boolean(
                        form.formState.errors.organizationType
                      )}
                    >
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
              <Label htmlFor="onboarding-team-size">Team size</Label>
              <Controller
                control={form.control}
                name="teamSize"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={form.formState.isSubmitting}
                  >
                    <SelectTrigger
                      id="onboarding-team-size"
                      aria-invalid={Boolean(form.formState.errors.teamSize)}
                    >
                      <SelectValue placeholder="Select size" />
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

          <div className="space-y-1.5">
            <Label htmlFor="onboarding-role">Your role in organization</Label>
            <Controller
              control={form.control}
              name="roleInOrganization"
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={field.onChange}
                  disabled={form.formState.isSubmitting}
                >
                  <SelectTrigger
                    id="onboarding-role"
                    aria-invalid={Boolean(
                      form.formState.errors.roleInOrganization
                    )}
                  >
                    <SelectValue placeholder="Select your role" />
                  </SelectTrigger>
                  <SelectContent>
                    {ORGANIZATION_ROLES.map((role) => (
                      <SelectItem key={role} value={role}>
                        {role}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {form.formState.errors.roleInOrganization ? (
              <p className="text-xs text-red-600">
                {form.formState.errors.roleInOrganization.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="onboarding-slug">
              Organization URL slug (optional)
            </Label>
            <Input
              id="onboarding-slug"
              type="text"
              placeholder="acme-talent"
              disabled={form.formState.isSubmitting}
              aria-invalid={Boolean(form.formState.errors.slug)}
              {...form.register("slug")}
            />
            <p className="text-xs text-muted-foreground">
              Lowercase letters, numbers, and hyphens only. Leave blank to auto-generate.
            </p>
            {form.formState.errors.slug ? (
              <p className="text-xs text-red-600">
                {form.formState.errors.slug.message}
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
            className="w-full"
            disabled={form.formState.isSubmitting}
          >
            {form.formState.isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Provisioning organization...
              </>
            ) : (
              "Create organization"
            )}
          </Button>
        </form>
      )}
    </AuthCardShell>
  );
}
