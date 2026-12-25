import type { Metadata } from "next";

import { MarketingCta } from "@/components/marketing/marketing-cta";
import { SectionHeading } from "@/components/marketing/section-heading";
import { ABOUT_CONTENT } from "@/lib/marketing-content";

export const metadata: Metadata = {
  title: "About",
  description:
    "Design principles behind HirePilot AI: grounded verbatim evidence, default tenant isolation, and excluding protected attributes from scoring.",
  alternates: { canonical: "/about" },
  openGraph: {
    title: "About | HirePilot AI",
    description:
      "Built for recruiting teams that need evidence, isolation, and explicit human authority.",
    url: "/about",
    images: ["/opengraph-image"],
  },
  twitter: { card: "summary_large_image", images: ["/opengraph-image"] },
};

export default function AboutPage() {
  return (
    <>
      <section className="border-b border-border bg-card">
        <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
          <SectionHeading
            as="h1"
            eyebrow="About HirePilot AI"
            title={ABOUT_CONTENT.headline}
            description={ABOUT_CONTENT.lead}
          />
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {ABOUT_CONTENT.principles.map((principle) => (
            <article
              key={principle.title}
              className="rounded-xl border border-border bg-card p-6"
            >
              <h2 className="text-base font-semibold text-foreground">
                {principle.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {principle.description}
              </p>
            </article>
          ))}
        </div>
      </section>

      <MarketingCta />
    </>
  );
}
