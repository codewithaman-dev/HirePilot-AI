import type { Metadata } from "next";
import { CheckCircle2 } from "lucide-react";

import { MarketingCta } from "@/components/marketing/marketing-cta";
import { SectionHeading } from "@/components/marketing/section-heading";
import { Badge } from "@/components/ui/badge";
import { FEATURES_CATALOG } from "@/lib/marketing-content";

export const metadata: Metadata = {
  title: "Features",
  description:
    "PDF/DOCX resume parsing, weighted candidate matching, pgvector RAG search, LangGraph assistant, scheduling, human approvals, and AI evaluations.",
  alternates: { canonical: "/features" },
  openGraph: {
    title: "Features | HirePilot AI",
    description:
      "Implemented recruitment modules built on tenant-isolated PostgreSQL RLS and explicit human sign-off.",
    url: "/features",
    images: ["/opengraph-image"],
  },
  twitter: { card: "summary_large_image", images: ["/opengraph-image"] },
};

export default function FeaturesPage() {
  return (
    <>
      <section className="border-b border-border bg-card">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <SectionHeading
            as="h1"
            eyebrow="Platform modules"
            title="Implemented capabilities across the recruiting workflow"
            description="Every module listed below reflects active workspace routes and FastAPI services in the current HirePilot AI build."
          />
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {FEATURES_CATALOG.map((feature) => (
            <article
              key={feature.id}
              className="flex flex-col rounded-xl border border-border bg-card p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="text-lg font-semibold tracking-tight text-foreground">
                  {feature.title}
                </h2>
                <Badge variant="outline" className="font-mono">
                  {feature.routeHint}
                </Badge>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {feature.summary}
              </p>
              <ul className="mt-4 space-y-2 border-t border-border pt-4 text-sm text-foreground">
                {feature.details.map((detail) => (
                  <li key={detail} className="flex items-start gap-2">
                    <CheckCircle2
                      className="mt-0.5 size-4 shrink-0 text-hp-teal-text"
                      aria-hidden="true"
                    />
                    <span className="leading-snug">{detail}</span>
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
