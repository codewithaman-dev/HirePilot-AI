import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Info } from "lucide-react";

import { ContactForm } from "@/components/marketing/contact-form";
import { SectionHeading } from "@/components/marketing/section-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CONTACT_INFO } from "@/lib/marketing-content";

export const metadata: Metadata = {
  title: "Contact",
  description:
    "Send a deployment, security review, or workspace onboarding inquiry to HirePilot AI.",
  alternates: { canonical: "/contact" },
  openGraph: {
    title: "Contact | HirePilot AI",
    description:
      "Deployment, security review, and workspace onboarding inquiries.",
    url: "/contact",
    images: ["/opengraph-image"],
  },
  twitter: { card: "summary_large_image", images: ["/opengraph-image"] },
};

export default function ContactPage() {
  return (
    <section className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
      <SectionHeading
        as="h1"
        eyebrow="Contact"
        title={CONTACT_INFO.headline}
        description="Send an inquiry about self-hosted or managed deployment, tenant security review, or early workspace onboarding."
      />

      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <ContactForm />
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-border bg-card p-6">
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

            <div className="mt-6 flex flex-col gap-2.5 border-t border-border pt-6">
              <Button asChild variant="outline" className="min-h-11 w-full">
                <Link href="/signup">Create workspace</Link>
              </Button>
              <Button asChild variant="ghost" className="min-h-11 w-full">
                <Link href="/security">Review security architecture</Link>
              </Button>
            </div>
          </div>

          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-hp-info/25 bg-hp-info-soft px-4 py-3 text-xs text-hp-info-text"
          >
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <Badge variant="info">Direct team review</Badge>
              <p className="leading-relaxed">
                Every inquiry is validated before submission and routed for
                review. If our intake service is temporarily unavailable, the
                form will display a clear error instead of dropping your note.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
