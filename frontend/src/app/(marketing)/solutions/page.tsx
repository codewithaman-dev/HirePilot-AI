import type { Metadata } from "next";
import { CheckCircle2 } from "lucide-react";

import { MarketingCta } from "@/components/marketing/marketing-cta";
import { SectionHeading } from "@/components/marketing/section-heading";
import { Badge } from "@/components/ui/badge";
import { SOLUTIONS_LIST } from "@/lib/marketing-content";

export const metadata: Metadata = {
  title: "Solutions",
  description:
    "How in-house recruiting teams, hiring managers, and talent operations use HirePilot AI for structured, auditable hiring.",
  alternates: { canonical: "/solutions" },
  openGraph: {
    title: "Solutions | HirePilot AI",
    description:
      "Role-scoped workflows for recruiters, hiring managers, and platform administrators.",
    url: "/solutions",
    images: ["/opengraph-image"],
  },
  twitter: { card: "summary_large_image", images: ["/opengraph-image"] },
};

export default function SolutionsPage() {
  return (
    <>
      <section className="border-b border-border bg-card">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <SectionHeading
            as="h1"
            eyebrow="Solutions"
            title="Built around real roles in the hiring loop"
            description="Assign least-privilege access across recruiters, hiring managers, and operations admins inside isolated organization workspaces."
          />
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="space-y-6">
          {SOLUTIONS_LIST.map((solution) => (
            <article
              key={solution.id}
              className="grid grid-cols-1 gap-6 rounded-xl border border-border bg-card p-6 lg:grid-cols-12 lg:p-8"
            >
              <div className="space-y-3 lg:col-span-6">
                <Badge variant="accent">{solution.audience}</Badge>
                <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  {solution.headline}
                </h2>
                <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                  {solution.summary}
                </p>
              </div>
              <ul className="space-y-3 border-t border-border pt-5 text-sm text-foreground lg:col-span-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
                {solution.capabilities.map((capability) => (
                  <li key={capability} className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="mt-0.5 size-4 shrink-0 text-hp-teal-text"
                      aria-hidden="true"
                    />
                    <span className="leading-relaxed">{capability}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <MarketingCta />
    </>
  );
}
