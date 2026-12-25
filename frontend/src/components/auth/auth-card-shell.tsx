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
    <div className="flex min-h-screen flex-col justify-center bg-[#F8FAFC] px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/40"
          >
            <div className="flex size-9 items-center justify-center rounded-lg bg-[#101828] text-white">
              <ShieldCheck className="size-5 text-[#14B8A6]" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-sm font-semibold tracking-tight text-[#101828]">
                HirePilot AI
              </span>
              <span className="block text-xs text-[#667085]">
                Enterprise Talent Operations
              </span>
            </div>
          </Link>
          <Link
            href="/"
            className="rounded text-xs font-medium text-[#667085] transition-colors hover:text-[#101828] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/40"
          >
            Back to overview
          </Link>
        </div>

        {!configured ? (
          <div
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-[#101828]"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 size-4 shrink-0 text-amber-600"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p className="font-semibold">
                  Supabase authentication is not configured yet
                </p>
                <p className="leading-relaxed text-[#667085]">
                  Add{" "}
                  <code className="font-mono text-[#101828]">
                    NEXT_PUBLIC_SUPABASE_URL
                  </code>{" "}
                  and{" "}
                  <code className="font-mono text-[#101828]">
                    NEXT_PUBLIC_SUPABASE_ANON_KEY
                  </code>{" "}
                  to{" "}
                  <code className="font-mono text-[#101828]">
                    frontend/.env.local
                  </code>{" "}
                  and restart the Next.js server to enable sign-in and workspace onboarding.
                </p>
              </div>
            </div>
          </div>
        ) : null}

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-[0_1px_3px_rgba(16,24,40,0.06)] sm:p-7">
          <div className="mb-5 space-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-[#101828]">
              {title}
            </h1>
            <p className="text-sm text-[#667085]">{description}</p>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
