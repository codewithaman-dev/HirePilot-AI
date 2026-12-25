"use client";

import { useState } from "react";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";

import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isSupabaseConfigured } from "@/lib/env";
import {
  forgotPasswordFormSchema,
  type ForgotPasswordFormValues,
} from "@/lib/schemas";
import { createClient } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const configured = isSupabaseConfigured();
  const [serverError, setServerError] = useState<string | null>(null);
  const [sentEmail, setSentEmail] = useState<string | null>(null);

  const form = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordFormSchema),
    defaultValues: {
      email: "",
    },
  });

  async function onSubmit(values: ForgotPasswordFormValues) {
    setServerError(null);
    const supabase = createClient();
    if (!supabase) {
      setServerError(
        "Supabase environment variables are missing. Configure frontend/.env.local first."
      );
      return;
    }

    const redirectTo = `${window.location.origin}/auth/callback?next=/reset-password`;
    const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
      redirectTo,
    });

    if (error) {
      setServerError(error.message);
      return;
    }

    setSentEmail(values.email);
  }

  return (
    <AuthCardShell
      title="Reset your password"
      description="Enter your work email address and we will send you a secure password recovery link."
    >
      {sentEmail ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-hp-teal/30 bg-hp-teal-soft p-4 text-sm text-foreground">
            <div className="flex items-start gap-2.5">
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0 text-hp-teal-text"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p className="font-semibold">Check your inbox</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  If an account exists for{" "}
                  <span className="font-medium text-foreground">{sentEmail}</span>,
                  we sent a password reset link. Open the link to choose a new password.
                </p>
              </div>
            </div>
          </div>

          <Button asChild variant="outline" className="w-full">
            <Link href="/login">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to sign in
            </Link>
          </Button>
        </div>
      ) : (
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-4"
          noValidate
        >
          <div className="space-y-1.5">
            <Label htmlFor="forgot-email">Work email</Label>
            <Input
              id="forgot-email"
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
                Sending reset link...
              </>
            ) : (
              "Send reset link"
            )}
          </Button>
        </form>
      )}

      <p className="mt-5 text-center text-xs text-muted-foreground">
        Remembered your password?{" "}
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
