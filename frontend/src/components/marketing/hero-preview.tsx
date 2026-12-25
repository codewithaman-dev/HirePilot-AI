import {
  Bot,
  Briefcase,
  CheckCircle2,
  FileSearch,
  FileText,
  Lock,
  ShieldCheck,
  Users,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";

const PREVIEW_NAV = [
  { label: "Dashboard", icon: Briefcase, active: false },
  { label: "Candidates", icon: Users, active: false },
  { label: "Matching", icon: FileSearch, active: true },
  { label: "Assistant", icon: Bot, active: false },
  { label: "Approvals", icon: ShieldCheck, active: false },
] as const;

export function HeroPreview() {
  return (
    <figure className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_8px_24px_rgba(16,24,40,0.06)]">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/60 px-4 py-2.5">
        <span className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
          <Lock className="size-3.5 text-hp-teal-text" aria-hidden="true" />
          Organization workspace &middot; RLS isolated
        </span>
        <Badge variant="teal">Illustrative workspace preview</Badge>
      </figcaption>

      <div className="grid grid-cols-1 md:grid-cols-[200px_1fr]">
        <div
          aria-hidden="true"
          className="hidden flex-col justify-between border-r border-secondary bg-primary p-4 text-primary-foreground md:flex"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <span className="size-2.5 rounded-full bg-hp-teal" />
              <span className="text-xs font-semibold tracking-tight">
                HirePilot AI
              </span>
            </div>
            <ul className="space-y-1">
              {PREVIEW_NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <li
                    key={item.label}
                    className={
                      item.active
                        ? "flex items-center gap-2 rounded-md bg-hp-accent px-2.5 py-2 text-xs font-medium text-white"
                        : "flex items-center gap-2 rounded-md px-2.5 py-2 text-xs font-medium text-slate-300"
                    }
                  >
                    <Icon className="size-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="pb-1.5 text-xs text-slate-400">Role: Recruiter</p>
        </div>

        <div className="space-y-4 bg-background p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-3.5">
              <p className="text-xs font-medium text-muted-foreground">
                Scoring rubric
              </p>
              <p className="mt-1 text-sm font-semibold text-foreground">
                Weighted &amp; snapshotted
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-3.5">
              <p className="text-xs font-medium text-muted-foreground">
                Evidence retrieval
              </p>
              <p className="mt-1 text-sm font-semibold text-foreground">
                pgvector 768-dim RAG
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-3.5">
              <p className="text-xs font-medium text-muted-foreground">
                External actions
              </p>
              <p className="mt-1 text-sm font-semibold text-foreground">
                Approval-gated
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText
                  className="size-4 shrink-0 text-hp-accent-text"
                  aria-hidden="true"
                />
                <p className="text-sm font-semibold text-foreground">
                  Sample rubric match breakdown
                </p>
              </div>
              <Badge variant="accent">Evidence cited</Badge>
            </div>

            <div className="mt-3 space-y-2.5 text-xs">
              <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-background p-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="font-medium text-foreground">
                  Required skills coverage
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="success">
                    <CheckCircle2 aria-hidden="true" />
                    Matched skills listed
                  </Badge>
                  <Badge variant="warning">Missing gaps flagged</Badge>
                </div>
              </div>

              <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-background p-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="font-medium text-foreground">
                  Interview scheduling proposal
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="info">Conflict check ready</Badge>
                  <Badge variant="outline">Pending human review</Badge>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </figure>
  );
}
