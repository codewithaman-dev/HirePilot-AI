import type { Metadata } from "next";

import { SectionHeading } from "@/components/marketing/section-heading";
import { Badge } from "@/components/ui/badge";
import { TERMS_SECTIONS } from "@/lib/marketing-content";

export const metadata: Metadata = {
  title: "Terms of Service (Draft)",
  description:
    "Draft operational terms outlining human oversight, acceptable use, and billing availability for HirePilot AI.",
  alternates: { canonical: "/terms" },
  openGraph: {
    title: "Terms of Service (Draft) | HirePilot AI",
    description:
      "Draft terms summary pending counsel-approved commercial release text.",
    url: "/terms",
    images: ["/opengraph-image"],
  },
  twitter: { card: "summary_large_image", images: ["/opengraph-image"] },
};

export default function TermsPage() {
  return (
    <article className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="space-y-4">
        <Badge variant="warning">Draft notice — pending legal review</Badge>
        <SectionHeading
          as="h1"
          title="Terms of Service"
          description="Draft summary of workspace responsibilities and acceptable use."
        />
      </div>

      <div className="mt-10 space-y-8 border-t border-border pt-8">
        {TERMS_SECTIONS.map((section) => (
          <section key={section.id} className="space-y-3">
            <h2 className="text-lg font-semibold text-foreground">
              {section.heading}
            </h2>
            {section.paragraphs.map((paragraph) => (
              <p
                key={paragraph}
                className="text-sm leading-relaxed text-muted-foreground sm:text-base"
              >
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </div>
    </article>
  );
}
