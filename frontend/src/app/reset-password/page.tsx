"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { PasswordInput } from "@/components/auth/password-input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useWorkspace } from "@/hooks/use-workspace";
import { ApiError, apiClient } from "@/lib/api";
import {
  resetPasswordFormSchema,
  type ResetPasswordFormValues,
} from "@/lib/schemas";
import { createClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const workspace = useWorkspace();
  const [serverError, setServerError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  const form = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(values: ResetPasswordFormValues) {
    setServerError(null);
    const supabase = createClient();
    if (!supabase) {
      setServerError(
        "Supabase environment variables are missing. Configure frontend/.env.local first."
      );
      return;
    }

    const { data, error } = await supabase.auth.updateUser({
      password: values.password,
    });

    if (error) {
      setServerError(error.message);
      return;
    }

    setCompleted(true);
    toast.success("Your password has been updated");

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token || !data.user) {
      router.replace("/login");
      return;
    }

    try {
      await apiClient.getMe(token);
      router.replace("/dashboard");
    } catch (err) {
      if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
        router.replace("/onboarding");
        return;
      }
      router.replace("/dashboard");
    }
  }

  return (
    <AuthCardShell
      title="Choose a new password"
      description="Set a strong password to protect your HirePilot AI workspace account."
    >
      {workspace.authLoading ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin text-hp-accent" />
          Verifying recovery session...
        </div>
      ) : !workspace.configured ? (
        <p className="text-sm text-muted-foreground">
          Configure Supabase environment variables above to reset your password.
        </p>
      ) : completed ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-hp-teal/30 bg-hp-teal-soft p-4 text-sm text-foreground">
            <div className="flex items-start gap-2.5">
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0 text-hp-teal-text"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">Password updated</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Redirecting you into your workspace...
                </p>
              </div>
            </div>
          </div>
          <Button asChild variant="accent" className="w-full">
            <Link href="/dashboard">Continue to workspace</Link>
          </Button>
        </div>
      ) : !workspace.user ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-background p-4 text-xs leading-relaxed text-muted-foreground">
            <div className="flex items-start gap-2.5">
              <KeyRound
                className="mt-0.5 size-4 shrink-0 text-hp-accent"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold text-foreground">
                  Recovery session required
                </p>
                <p className="mt-1">
                  Open the password reset link from your email, or request a new recovery email below.
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Button asChild variant="accent" className="w-full">
              <Link href="/forgot-password">Request new reset link</Link>
            </Button>
            <Button asChild variant="outline" className="w-full">
              <Link href="/login">Back to sign in</Link>
            </Button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-4"
          noValidate
        >
          <div className="space-y-1.5">
            <Label htmlFor="reset-password">New password</Label>
            <PasswordInput
              id="reset-password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              disabled={form.formState.isSubmitting}
              aria-invalid={Boolean(form.formState.errors.password)}
              {...form.register("password")}
            />
            {form.formState.errors.password ? (
              <p className="text-xs text-red-600">
                {form.formState.errors.password.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reset-confirm-password">Confirm new password</Label>
            <PasswordInput
              id="reset-confirm-password"
              autoComplete="new-password"
              placeholder="Repeat your new password"
              disabled={form.formState.isSubmitting}
              aria-invalid={Boolean(form.formState.errors.confirmPassword)}
              {...form.register("confirmPassword")}
            />
            {form.formState.errors.confirmPassword ? (
              <p className="text-xs text-red-600">
                {form.formState.errors.confirmPassword.message}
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
                Updating password...
              </>
            ) : (
              "Update password"
            )}
          </Button>
        </form>
      )}
    </AuthCardShell>
  );
}
