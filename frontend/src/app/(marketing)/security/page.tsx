import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";

import { MarketingCta } from "@/components/marketing/marketing-cta";
import { SectionHeading } from "@/components/marketing/section-heading";
import { SECURITY_CONTROLS } from "@/lib/marketing-content";

export const metadata: Metadata = {
  title: "Security",
  description:
    "21 RLS-enabled PostgreSQL tables, JWT verification, 5-role RBAC, private storage, prompt-injection defense, and encrypted OAuth tokens.",
  alternates: { canonical: "/security" },
  openGraph: {
    title: "Security | HirePilot AI",
    description:
      "Technical controls enforcing tenant isolation, RBAC, prompt-injection defense, and human approval gates.",
    url: "/security",
    images: ["/opengraph-image"],
  },
  twitter: { card: "summary_large_image", images: ["/opengraph-image"] },
};

export default function SecurityPage() {
  return (
    <>
      <section className="border-b border-border bg-card">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <SectionHeading
            as="h1"
            eyebrow="Security architecture"
            title="Isolation, verification, and auditability implemented in code"
            description="No placeholder compliance badges—every control below maps to concrete database migrations, FastAPI guards, and storage policies."
          />
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {SECURITY_CONTROLS.map((control) => (
            <article
              key={control.id}
              className="flex flex-col rounded-xl border border-border bg-card p-6"
            >
              <div className="flex size-9 items-center justify-center rounded-lg bg-hp-teal-soft text-hp-teal-text">
                <ShieldCheck className="size-4" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-foreground">
                {control.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {control.summary}
              </p>
              <p className="mt-auto border-t border-border pt-4 font-mono text-xs text-muted-foreground">
                {control.verification}
              </p>
            </article>
          ))}
        </div>
      </section>

      <MarketingCta
        title="Need a technical security walkthrough?"
        description="Review our current architecture disclosures or request a deployment review."
        primaryLabel="View contact status"
        primaryHref="/contact"
        secondaryLabel="Read FAQ"
        secondaryHref="/faq"
      />
    </>
  );
}
