import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, MailCheck } from "lucide-react";

import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Verify Email",
  description:
    "Confirm your work email address to activate your HirePilot AI workspace account.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function VerifyEmailPage() {
  return (
    <AuthCardShell
      title="Verify your email address"
      description="Confirm your work email to complete account activation and begin organization onboarding."
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-hp-teal/30 bg-hp-teal-soft p-4 text-sm text-foreground">
          <div className="flex items-start gap-2.5">
            <MailCheck
              className="mt-0.5 size-4 shrink-0 text-hp-teal-text"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-semibold">Check your inbox</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Open the verification link sent by Supabase Authentication to
                confirm your account. Links expire after a short period; if yours
                has expired, return to sign in or create a new request.
              </p>
            </div>
          </div>
        </div>

        <ul className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
          <li>1. Check spam or junk folders if the email does not arrive within two minutes.</li>
          <li>2. Open the confirmation link in the same browser to proceed to onboarding.</li>
          <li>3. Contact your workspace owner if your organization uses a managed invite flow.</li>
        </ul>

        <div className="flex flex-col gap-2 pt-1">
          <Button asChild variant="accent" className="w-full">
            <Link href="/login">Continue to sign in</Link>
          </Button>
          <Button asChild variant="outline" className="w-full">
            <Link href="/signup">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to create account
            </Link>
          </Button>
        </div>
      </div>
    </AuthCardShell>
  );
}
