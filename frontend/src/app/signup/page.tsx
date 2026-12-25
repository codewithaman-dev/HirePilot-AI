"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { PasswordInput } from "@/components/auth/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isSupabaseConfigured } from "@/lib/env";
import { signupFormSchema, type SignupFormValues } from "@/lib/schemas";
import { createClient } from "@/lib/supabase/client";

export default function SignupPage() {
  const router = useRouter();
  const configured = isSupabaseConfigured();
  const [serverError, setServerError] = useState<string | null>(null);
  const [verificationEmailSent, setVerificationEmailSent] = useState<string | null>(
    null
  );

  const form = useForm<SignupFormValues>({
    resolver: zodResolver(signupFormSchema),
    defaultValues: {
      fullName: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(values: SignupFormValues) {
    setServerError(null);
    const supabase = createClient();
    if (!supabase) {
      setServerError(
        "Supabase environment variables are missing. Configure frontend/.env.local first."
      );
      return;
    }

    const emailRedirectTo = `${window.location.origin}/auth/callback?next=/onboarding`;

    const { data, error } = await supabase.auth.signUp({
      email: values.email,
      password: values.password,
      options: {
        data: {
          full_name: values.fullName,
        },
        emailRedirectTo,
      },
    });

    if (error) {
      setServerError(error.message);
      return;
    }

    if (data.session) {
      toast.success("Account created. Let's set up your workspace.");
      router.push("/onboarding");
      return;
    }

    setVerificationEmailSent(values.email);
  }

  return (
    <AuthCardShell
      title="Create your HirePilot AI account"
      description="Start a tenant-isolated workspace for your recruiting team."
    >
      {verificationEmailSent ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-hp-teal/30 bg-hp-teal-soft p-4 text-sm text-foreground">
            <div className="flex items-start gap-2.5">
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0 text-hp-teal-text"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p className="font-semibold">Check your email to confirm</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  We sent a confirmation link to{" "}
                  <span className="font-medium text-foreground">
                    {verificationEmailSent}
                  </span>
                  . After confirming, sign in to create your workspace.
                </p>
              </div>
            </div>
          </div>
          <Button asChild variant="accent" className="w-full">
            <Link href="/login">Continue to sign in</Link>
          </Button>
        </div>
      ) : (
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-4"
          noValidate
        >
          <div className="space-y-1.5">
            <Label htmlFor="signup-fullname">Full name</Label>
            <Input
              id="signup-fullname"
              type="text"
              autoComplete="name"
              placeholder="Alex Rivera"
              disabled={!configured || form.formState.isSubmitting}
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
            <Label htmlFor="signup-email">Email</Label>
            <Input
              id="signup-email"
              type="email"
              autoComplete="email"
              placeholder="name@company.com"
              disabled={!configured || form.formState.isSubmitting}
              aria-invalid={Boolean(form.formState.errors.email)}
              {...form.register("email")}
            />
            {form.formState.errors.email ? (
              <p className="text-xs text-red-600">
                {form.formState.errors.email.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="signup-password">Password</Label>
            <PasswordInput
              id="signup-password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              disabled={!configured || form.formState.isSubmitting}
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
            <Label htmlFor="signup-confirm">Confirm password</Label>
            <PasswordInput
              id="signup-confirm"
              autoComplete="new-password"
              placeholder="Repeat your password"
              disabled={!configured || form.formState.isSubmitting}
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
            disabled={!configured || form.formState.isSubmitting}
          >
            {form.formState.isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Creating account...
              </>
            ) : (
              "Create account"
            )}
          </Button>
        </form>
      )}

      <p className="mt-5 text-center text-xs text-muted-foreground">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-medium text-hp-accent-text hover:underline"
        >
          Sign in
        </Link>
      </p>
    </AuthCardShell>
  );
}
