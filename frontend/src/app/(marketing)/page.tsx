import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Lock,
  ShieldCheck,
} from "lucide-react";

import { HeroPreview } from "@/components/marketing/hero-preview";
import { JsonLd } from "@/components/marketing/json-ld";
import { MarketingCta } from "@/components/marketing/marketing-cta";
import { SectionHeading } from "@/components/marketing/section-heading";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import {
  FAQ_ITEMS,
  FEATURES_CATALOG,
  HERO_CONTENT,
  SECURITY_CONTROLS,
  SOLUTIONS_LIST,
  WORKFLOW_STEPS,
} from "@/lib/marketing-content";

const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://hirepilot.ai"
).replace(/\/+$/, "");

export const metadata: Metadata = {
  title: {
    absolute:
      "HirePilot AI — Structured Hiring with Explainable AI & Human Sign-off",
  },
  description:
    "Parse resumes, score candidates against weighted job rubrics with citations, search with pgvector RAG, and require human approvals before external actions run.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "HirePilot AI — Structured Hiring with Explainable AI & Human Sign-off",
    description:
      "Multi-tenant recruitment operations with structured resume parsing, rubric matching, pgvector RAG, and approval-gated AI workflows.",
    url: "/",
    images: ["/opengraph-image"],
  },
  twitter: { card: "summary_large_image", images: ["/opengraph-image"] },
};

export default function HomePage() {
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: "HirePilot AI",
        url: siteUrl,
        description:
          "Multi-tenant B2B recruitment operations workspace with evidence-cited AI workflows and human sign-off.",
      },
      {
        "@type": "WebSite",
        name: "HirePilot AI",
        url: siteUrl,
      },
      {
        "@type": "SoftwareApplication",
        name: "HirePilot AI",
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        url: siteUrl,
        description:
          "Structured resume parsing, weighted candidate matching, pgvector RAG search, interview scheduling, approval queues, and audit logs.",
      },
    ],
  };

  return (
    <>
      <JsonLd data={structuredData} />

      <section className="border-b border-border bg-card">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <SectionHeading
              as="h1"
              align="center"
              eyebrow={HERO_CONTENT.eyebrow}
              title={HERO_CONTENT.headline}
              description={HERO_CONTENT.subheadline}
            />

            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              <Button asChild variant="accent" size="lg" className="min-h-11">
                <Link href={HERO_CONTENT.primaryCta.href}>
                  {HERO_CONTENT.primaryCta.label}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="min-h-11">
                <Link href={HERO_CONTENT.secondaryCta.href}>
                  {HERO_CONTENT.secondaryCta.label}
                </Link>
              </Button>
            </div>

            <ul className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground sm:text-sm lg:flex-nowrap lg:whitespace-nowrap">
              {HERO_CONTENT.highlights.map((item) => (
                <li key={item} className="inline-flex items-center gap-1.5">
                  <CheckCircle2
                    className="size-4 shrink-0 text-hp-teal-text"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-12">
            <HeroPreview />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Workflow"
          title="Four governed steps from upload to scheduled interview"
          description="Every stage persists structured records, isolates tenant data, and preserves reviewer visibility."
        />

        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-border bg-card p-5"
            >
              <p className="font-mono text-xs font-semibold text-hp-accent-text tabular-nums">
                {item.step}
              </p>
              <h3 className="mt-2 text-base font-semibold text-foreground">
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-border bg-card">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <SectionHeading
              eyebrow="Platform capabilities"
              title="Purpose-built modules for recruiting operations"
              description="Every capability on this page maps directly to implemented workspace modules."
            />
            <Button asChild variant="outline" className="w-fit shrink-0">
              <Link href="/features">
                View all features
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
            {FEATURES_CATALOG.slice(0, 4).map((feature) => (
              <div
                key={feature.id}
                className="flex flex-col rounded-xl border border-border bg-background p-5"
              >
                <h3 className="text-base font-semibold text-foreground">
                  {feature.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {feature.summary}
                </p>
                <Link
                  href="/features"
                  className="mt-auto pt-4 text-xs font-medium text-hp-accent-text hover:underline"
                >
                  Read technical details
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <SectionHeading
            eyebrow="Solutions"
            title="Built for every role in the hiring loop"
            description="Least-privilege workflows for recruiters, hiring managers, and platform operators."
          />
          <Button asChild variant="outline" className="w-fit shrink-0">
            <Link href="/solutions">
              Explore solutions
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
          {SOLUTIONS_LIST.map((solution) => (
            <div
              key={solution.id}
              className="rounded-xl border border-border bg-card p-5"
            >
              <p className="text-xs font-medium text-hp-accent-text">
                {solution.audience}
              </p>
              <h3 className="mt-2 text-base font-semibold text-foreground">
                {solution.headline}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {solution.summary}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-border bg-card">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <SectionHeading
              eyebrow="Security & governance"
              title="Tenant isolation and human approval enforced in code"
              description="Built on Supabase PostgreSQL Row Level Security, verified Bearer JWTs, and explicit permission checks."
            />
            <Button asChild variant="outline" className="w-fit shrink-0">
              <Link href="/security">
                <ShieldCheck className="size-4" aria-hidden="true" />
                Security architecture
              </Link>
            </Button>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
            {SECURITY_CONTROLS.slice(0, 3).map((control) => (
              <div
                key={control.id}
                className="rounded-xl border border-border bg-background p-5"
              >
                <Lock
                  className="size-4 text-hp-teal-text"
                  aria-hidden="true"
                />
                <h3 className="mt-3 text-sm font-semibold text-foreground">
                  {control.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {control.summary}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <SectionHeading
          align="center"
          eyebrow="FAQ"
          title="Common questions"
          description="Clear answers on isolation, resume formats, approvals, and pricing status."
        />
        <div className="mt-8 rounded-xl border border-border bg-card px-5 sm:px-6">
          <Accordion type="single" collapsible>
            {FAQ_ITEMS.slice(0, 4).map((item, idx) => (
              <AccordionItem key={item.question} value={`home-faq-${idx}`}>
                <AccordionTrigger className="min-h-12 text-sm sm:text-base">
                  {item.question}
                </AccordionTrigger>
                <AccordionContent>{item.answer}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
        <div className="mt-5 text-center">
          <Link
            href="/faq"
            className="text-sm font-medium text-hp-accent-text hover:underline"
          >
            View all frequently asked questions
          </Link>
        </div>
      </section>

      <MarketingCta />
    </>
  );
}
