import Link from "next/link";
import { Layers } from "lucide-react";

import { MARKETING_FOOTER_LINKS } from "@/lib/marketing-content";

export function MarketingFooter() {
  return (
    <footer className="border-t border-border bg-card">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Layers className="size-4" aria-hidden="true" />
              </span>
              <span className="text-sm font-semibold tracking-tight">
                HirePilot AI
              </span>
            </Link>
            <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
              Multi-tenant recruitment operations with structured parsing,
              evidence-cited matching, and explicit human approvals.
            </p>
          </div>

          {MARKETING_FOOTER_LINKS.map((group) => (
            <div key={group.heading} className="space-y-3">
              <h2 className="text-xs font-semibold tracking-wide text-foreground uppercase">
                {group.heading}
              </h2>
              <ul className="space-y-2">
                {group.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="inline-flex min-h-8 items-center text-sm text-muted-foreground transition-colors hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; 2026 HirePilot AI. All rights reserved.</p>
          <p>
            Built for human-reviewed hiring workflows. Legal pages are draft
            notices pending counsel review.
          </p>
        </div>
      </div>
    </footer>
  );
}
