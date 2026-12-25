import type { Metadata } from "next";

import { SectionHeading } from "@/components/marketing/section-heading";
import { Badge } from "@/components/ui/badge";
import { PRIVACY_SECTIONS } from "@/lib/marketing-content";

export const metadata: Metadata = {
  title: "Privacy Policy (Draft)",
  description:
    "Draft summary describing technical data categories, storage isolation, and optional third-party processors in HirePilot AI.",
  alternates: { canonical: "/privacy" },
  openGraph: {
    title: "Privacy Policy (Draft) | HirePilot AI",
    description:
      "Draft technical privacy summary pending counsel-approved launch copy.",
    url: "/privacy",
    images: ["/opengraph-image"],
  },
  twitter: { card: "summary_large_image", images: ["/opengraph-image"] },
};

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="space-y-4">
        <Badge variant="warning">Draft notice — pending legal review</Badge>
        <SectionHeading
          as="h1"
          title="Privacy Policy"
          description="Technical overview of how the HirePilot AI workspace stores and isolates data."
        />
      </div>

      <div className="mt-10 space-y-8 border-t border-border pt-8">
        {PRIVACY_SECTIONS.map((section) => (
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
