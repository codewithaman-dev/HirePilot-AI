import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Info } from "lucide-react";

import { SectionHeading } from "@/components/marketing/section-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CONTACT_INFO } from "@/lib/marketing-content";

export const metadata: Metadata = {
  title: "Contact",
  description:
    "Contact status and deployment review information for HirePilot AI.",
  alternates: { canonical: "/contact" },
  openGraph: {
    title: "Contact | HirePilot AI",
    description:
      "Deployment, security review, and workspace onboarding information.",
    url: "/contact",
  },
};

export default function ContactPage() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8">
      <SectionHeading
        as="h1"
        eyebrow="Contact"
        title={CONTACT_INFO.headline}
        description={CONTACT_INFO.subheadline}
      />

      {!CONTACT_INFO.isEndpointConfigured ? (
        <div
          role="status"
          className="mt-8 flex items-start gap-3 rounded-xl border border-hp-warning/30 bg-hp-warning-soft px-4 py-3.5 text-sm text-hp-warning-text"
        >
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <Badge variant="warning">Submission endpoint not configured</Badge>
            <p className="leading-relaxed">{CONTACT_INFO.statusNote}</p>
          </div>
        </div>
      ) : null}

      <div className="mt-8 rounded-xl border border-border bg-card p-6">
        <h2 className="text-base font-semibold text-foreground">
          Common review topics
        </h2>
        <ul className="mt-4 space-y-2.5 text-sm text-foreground">
          {CONTACT_INFO.topics.map((topic) => (
            <li key={topic} className="flex items-center gap-2">
              <CheckCircle2
                className="size-4 shrink-0 text-hp-teal-text"
                aria-hidden="true"
              />
              <span>{topic}</span>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-col gap-3 border-t border-border pt-6 sm:flex-row">
          <Button asChild variant="accent" className="min-h-11">
            <Link href="/signup">Create workspace</Link>
          </Button>
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/security">Review security architecture</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
