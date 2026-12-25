import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Info } from "lucide-react";

import { SectionHeading } from "@/components/marketing/section-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PRICING_NOTICE, PRICING_PLANS } from "@/lib/marketing-content";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Illustrative proposed tier structures for HirePilot AI. Self-serve automated billing is not active yet.",
  alternates: { canonical: "/pricing" },
  openGraph: {
    title: "Pricing | HirePilot AI",
    description:
      "Proposed planning tiers for HirePilot AI workspaces (billing not yet active).",
    url: "/pricing",
    images: ["/opengraph-image"],
  },
  twitter: { card: "summary_large_image", images: ["/opengraph-image"] },
};

export default function PricingPage() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <SectionHeading
        as="h1"
        align="center"
        eyebrow="Illustrative plans"
        title="Proposed workspace tiers"
        description="Plan structure outlined for deployment discussions while commercial terms are finalized."
      />

      <div
        role="note"
        className="mx-auto mt-8 flex max-w-3xl items-start gap-3 rounded-xl border border-hp-warning/30 bg-hp-warning-soft px-4 py-3.5 text-sm text-hp-warning-text"
      >
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>{PRICING_NOTICE}</p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {PRICING_PLANS.map((plan) => (
          <article
            key={plan.id}
            className="flex flex-col rounded-xl border border-border bg-card p-6"
          >
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-lg font-semibold text-foreground">
                {plan.name}
              </h2>
              {plan.isIllustrative ? (
                <Badge variant="warning">Illustrative</Badge>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{plan.audience}</p>
            <p className="mt-5 text-2xl font-semibold tracking-tight text-foreground">
              {plan.priceLabel}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {plan.summary}
            </p>

            <ul className="mt-5 space-y-2.5 border-t border-border pt-5 text-sm text-foreground">
              {plan.features.map((feature) => (
                <li key={feature} className="flex items-start gap-2">
                  <CheckCircle2
                    className="mt-0.5 size-4 shrink-0 text-hp-teal-text"
                    aria-hidden="true"
                  />
                  <span className="leading-snug">{feature}</span>
                </li>
              ))}
            </ul>

            <Button
              asChild
              variant={plan.id === "growth" ? "accent" : "outline"}
              className="mt-6 min-h-11 w-full"
            >
              <Link href={plan.ctaHref}>{plan.ctaLabel}</Link>
            </Button>
          </article>
        ))}
      </div>
    </section>
  );
}
