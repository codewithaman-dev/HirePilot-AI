"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { AlertCircle, ShieldCheck } from "lucide-react";

import { isSupabaseConfigured } from "@/lib/env";

export function AuthCardShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  const configured = isSupabaseConfigured();

  return (
    <div className="flex min-h-screen flex-col justify-center bg-background px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-md space-y-6">
        <header className="flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <ShieldCheck className="size-5 text-hp-teal" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-sm font-semibold tracking-tight text-foreground">
                HirePilot AI
              </span>
              <span className="block text-xs text-muted-foreground">
                Enterprise Talent Operations
              </span>
            </div>
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded px-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            Back to home
          </Link>
        </header>

        <main className="space-y-6">
        {!configured ? (
          <div
            role="alert"
            className="rounded-xl border border-hp-warning/30 bg-hp-warning-soft p-4 text-xs text-foreground"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 size-4 shrink-0 text-hp-warning-text"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p className="font-semibold">
                  Supabase authentication is not configured yet
                </p>
                <p className="leading-relaxed text-muted-foreground">
                  Add{" "}
                  <code className="font-mono text-foreground">
                    NEXT_PUBLIC_SUPABASE_URL
                  </code>{" "}
                  and{" "}
                  <code className="font-mono text-foreground">
                    NEXT_PUBLIC_SUPABASE_ANON_KEY
                  </code>{" "}
                  to{" "}
                  <code className="font-mono text-foreground">
                    frontend/.env.local
                  </code>{" "}
                  and restart the Next.js server to enable sign-in and workspace onboarding.
                </p>
              </div>
            </div>
          </div>
        ) : null}

        <div className="rounded-xl border border-border bg-card p-6 shadow-[0_1px_3px_rgba(16,24,40,0.06)] sm:p-7">
          <div className="mb-5 space-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              {title}
            </h1>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
          {children}
        </div>
        </main>
      </div>
    </div>
  );
}
