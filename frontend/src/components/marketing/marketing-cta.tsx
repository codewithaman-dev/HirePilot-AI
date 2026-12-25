import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";

export interface MarketingCtaProps {
  title?: string;
  description?: string;
  primaryLabel?: string;
  primaryHref?: string;
  secondaryLabel?: string;
  secondaryHref?: string;
}

export function MarketingCta({
  title = "Start structured hiring with explicit human oversight",
  description = "Create a tenant-isolated workspace to parse resumes, score fit against weighted rubrics, and audit every AI-assisted step.",
  primaryLabel = "Create workspace",
  primaryHref = "/signup",
  secondaryLabel = "Explore features",
  secondaryHref = "/features",
}: MarketingCtaProps) {
  return (
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-secondary bg-primary px-6 py-10 text-primary-foreground sm:px-10 sm:py-12">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-2.5">
            <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              {title}
            </h2>
            <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
              {description}
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:shrink-0">
            <Button
              asChild
              variant="accent"
              size="lg"
              className="min-h-11 w-full sm:w-auto"
            >
              <Link href={primaryHref}>
                {primaryLabel}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="min-h-11 w-full border-slate-600 bg-transparent text-white hover:bg-secondary hover:text-white sm:w-auto"
            >
              <Link href={secondaryHref}>{secondaryLabel}</Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
