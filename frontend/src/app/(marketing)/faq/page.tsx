import type { Metadata } from "next";

import { JsonLd } from "@/components/marketing/json-ld";
import { MarketingCta } from "@/components/marketing/marketing-cta";
import { SectionHeading } from "@/components/marketing/section-heading";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { FAQ_ITEMS } from "@/lib/marketing-content";

export const metadata: Metadata = {
  title: "FAQ",
  description:
    "Answers to common questions about HirePilot AI tenant isolation, supported resume formats, Google Calendar OAuth, human approvals, and pricing.",
  alternates: { canonical: "/faq" },
  openGraph: {
    title: "FAQ | HirePilot AI",
    description:
      "Technical and operational answers for recruiting teams evaluating HirePilot AI.",
    url: "/faq",
    images: ["/opengraph-image"],
  },
  twitter: { card: "summary_large_image", images: ["/opengraph-image"] },
};

export default function FaqPage() {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ_ITEMS.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };

  return (
    <>
      <JsonLd data={faqSchema} />

      <section className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8">
        <SectionHeading
          as="h1"
          eyebrow="FAQ"
          title="Frequently asked questions"
          description="Straight answers on security boundaries, supported formats, AI guardrails, and current build status."
        />

        <div className="mt-10 rounded-xl border border-border bg-card px-5 sm:px-6">
          <h2 className="sr-only">Questions and answers</h2>
          <Accordion type="single" collapsible>
            {FAQ_ITEMS.map((item, idx) => (
              <AccordionItem key={item.question} value={`item-${idx}`}>
                <AccordionTrigger className="min-h-12 text-sm sm:text-base">
                  {item.question}
                </AccordionTrigger>
                <AccordionContent>{item.answer}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      <MarketingCta />
    </>
  );
}
