"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { PasswordInput } from "@/components/auth/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, apiClient } from "@/lib/api";
import { resolveSafeRedirectPath } from "@/lib/auth-redirect";
import { isSupabaseConfigured } from "@/lib/env";
import { loginFormSchema, type LoginFormValues } from "@/lib/schemas";
import { createClient } from "@/lib/supabase/client";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const configured = isSupabaseConfigured();
  const [serverError, setServerError] = useState<string | null>(null);

  const authCallbackFailed =
    searchParams.get("error") === "auth_callback_failed";
  const authCallbackFlow = searchParams.get("flow");
  const nextRedirect = resolveSafeRedirectPath(searchParams.get("next"), "/dashboard");

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  async function onSubmit(values: LoginFormValues) {
    setServerError(null);
    const supabase = createClient();
    if (!supabase) {
      setServerError(
        "Supabase environment variables are missing. Configure frontend/.env.local first."
      );
      return;
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: values.email,
      password: values.password,
    });

    if (error) {
      setServerError(error.message);
      return;
    }

    const token = data.session?.access_token;
    if (!token) {
      toast.success("Signed in");
      router.replace(nextRedirect);
      router.refresh();
      return;
    }

    try {
      await apiClient.getMe(token);
      toast.success("Signed in");
      router.replace(nextRedirect === "/onboarding" ? "/dashboard" : nextRedirect);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 403 && err.message.toLowerCase().includes("suspended")) {
        setServerError(err.message);
        return;
      }
      if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
        toast.info("Create your organization workspace to finish setup");
        router.replace("/onboarding");
        router.refresh();
        return;
      }
      toast.success("Signed in");
      router.replace(nextRedirect);
      router.refresh();
    }
  }

  return (
    <>
      {authCallbackFailed ? (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          {authCallbackFlow === "recovery" ? (
            <>
              Password reset link was invalid or expired. Please{" "}
              <Link href="/forgot-password" className="font-semibold underline">
                request a new reset link
              </Link>{" "}
              or sign in below.
            </>
          ) : (
            "Email verification link was invalid or expired. Please sign in or request a new confirmation email."
          )}
        </div>
      ) : null}

      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-4"
        noValidate
      >
        <div className="space-y-1.5">
          <Label htmlFor="login-email">Email</Label>
          <Input
            id="login-email"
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
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="login-password">Password</Label>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-hp-accent-text hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            placeholder="Enter your password"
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
              Signing in...
            </>
          ) : (
            "Sign in"
          )}
        </Button>
      </form>
    </>
  );
}

export default function LoginPage() {
  return (
    <AuthCardShell
      title="Sign in to HirePilot AI"
      description="Access your organization's recruitment operations and approval queue."
    >
      <Suspense
        fallback={
          <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-hp-accent" />
            Loading sign-in form...
          </div>
        }
      >
        <LoginFormContent />
      </Suspense>

      <p className="mt-5 text-center text-xs text-muted-foreground">
        New to HirePilot AI?{" "}
        <Link
          href="/signup"
          className="font-medium text-hp-accent-text hover:underline"
        >
          Create an account
        </Link>
      </p>
    </AuthCardShell>
  );
}
