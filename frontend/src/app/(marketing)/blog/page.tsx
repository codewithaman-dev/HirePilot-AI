import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Clock3 } from "lucide-react";

import { JsonLd } from "@/components/marketing/json-ld";
import { MarketingCta } from "@/components/marketing/marketing-cta";
import { SectionHeading } from "@/components/marketing/section-heading";
import { Badge } from "@/components/ui/badge";
import { BLOG_POSTS } from "@/lib/blog-content";

const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://hirepilot.ai"
).replace(/\/+$/, "");

export const metadata: Metadata = {
  title: "Engineering Blog",
  description:
    "Technical notes from HirePilot AI Engineering on explainable candidate matching, pgvector RAG search, and human-in-the-loop recruiting agents.",
  alternates: { canonical: "/blog" },
  openGraph: {
    title: "Engineering Blog | HirePilot AI",
    description:
      "Architecture notes on explainable matching, grounded RAG, and AI approval governance.",
    url: "/blog",
    images: ["/opengraph-image"],
  },
  twitter: { card: "summary_large_image", images: ["/opengraph-image"] },
};

export default function BlogIndexPage() {
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: siteUrl },
      {
        "@type": "ListItem",
        position: 2,
        name: "Blog",
        item: `${siteUrl}/blog`,
      },
    ],
  };

  return (
    <>
      <JsonLd data={breadcrumbJsonLd} />

      <section className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
        <SectionHeading
          as="h1"
          eyebrow="Engineering Blog"
          title="Architecture notes on trustworthy recruitment AI"
          description="Practical articles grounded in HirePilot AI's actual codebase—weighted matching, tenant-isolated pgvector RAG, and human approval checkpoints."
        />

        <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {BLOG_POSTS.map((post) => (
            <article
              key={post.slug}
              className="flex h-full flex-col rounded-xl border border-border bg-card p-6 transition-colors hover:border-hp-accent/40"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="accent">{post.category}</Badge>
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                  <Clock3 className="size-3.5" aria-hidden="true" />
                  {post.readingTimeMinutes} min read
                </span>
              </div>

              <h2 className="mt-4 text-lg font-semibold leading-snug text-foreground">
                <Link
                  href={`/blog/${post.slug}`}
                  className="outline-none hover:text-hp-accent-text focus-visible:underline"
                >
                  {post.title}
                </Link>
              </h2>

              <p className="mt-2.5 flex-1 text-sm leading-relaxed text-muted-foreground">
                {post.description}
              </p>

              <div className="mt-5 flex items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
                <time dateTime={post.publishedAt}>{post.publishedAt}</time>
                <Link
                  href={`/blog/${post.slug}`}
                  className="inline-flex min-h-8 items-center gap-1 font-medium text-hp-accent-text hover:underline"
                >
                  Read article
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      <MarketingCta
        secondaryLabel="Contact us"
        secondaryHref="/contact"
      />
    </>
  );
}
