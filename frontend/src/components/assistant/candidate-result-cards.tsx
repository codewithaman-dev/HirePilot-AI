"use client";

import Link from "next/link";
import { Briefcase, ExternalLink, MapPin } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { CandidateCardItem } from "@/lib/agent-types";
import { cn } from "@/lib/utils";

export interface CandidateResultCardsProps {
  candidates: readonly CandidateCardItem[];
  className?: string;
}

function formatStage(stage: string): string {
  return stage
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function CandidateResultCards({
  candidates,
  className,
}: CandidateResultCardsProps) {
  if (candidates.length === 0) return null;

  return (
    <section
      aria-label="Candidate results"
      className={cn("space-y-2", className)}
    >
      <p className="text-xs font-semibold text-foreground">
        Matching candidates{" "}
        <span className="font-mono font-normal text-muted-foreground tabular-nums">
          ({candidates.length})
        </span>
      </p>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {candidates.map((cand) => {
          const score =
            typeof cand.match_score === "number" &&
            Number.isFinite(cand.match_score)
              ? Math.round(cand.match_score)
              : null;
          const visibleSkills = cand.skills.slice(0, 5);
          const extraSkillsCount = Math.max(0, cand.skills.length - visibleSkills.length);

          return (
            <article
              key={cand.id}
              className="flex flex-col justify-between gap-2.5 rounded-lg border border-border bg-card p-3.5 transition-colors hover:border-hp-accent/40"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-foreground">
                      {cand.full_name}
                    </h3>
                    {cand.current_title ? (
                      <p className="truncate text-xs text-muted-foreground">
                        {cand.current_title}
                      </p>
                    ) : null}
                  </div>
                  {score !== null ? (
                    <Badge
                      variant={score >= 70 ? "teal" : "secondary"}
                      className="shrink-0 font-mono text-xs tabular-nums"
                    >
                      {score}% match
                    </Badge>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {cand.location ? (
                    <span className="inline-flex items-center gap-1 min-w-0">
                      <MapPin className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="truncate">{cand.location}</span>
                    </span>
                  ) : null}
                  {typeof cand.years_experience === "number" ? (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Briefcase className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                      {cand.years_experience}{" "}
                      {cand.years_experience === 1 ? "yr" : "yrs"}
                    </span>
                  ) : null}
                  {cand.pipeline_stage ? (
                    <Badge
                      variant="outline"
                      className="h-4.5 border-border bg-background px-1.5 text-xs font-medium text-foreground"
                    >
                      {formatStage(cand.pipeline_stage)}
                    </Badge>
                  ) : null}
                </div>

                {cand.summary ? (
                  <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                    {cand.summary}
                  </p>
                ) : null}

                {visibleSkills.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {visibleSkills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded border border-border bg-background px-1.5 py-0.5 text-xs font-medium text-foreground"
                      >
                        {skill}
                      </span>
                    ))}
                    {extraSkillsCount > 0 ? (
                      <span className="rounded px-1 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                        +{extraSkillsCount}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="border-t border-border pt-2">
                <Link
                  href={`/candidates/${encodeURIComponent(cand.id)}`}
                  className="inline-flex items-center gap-1 rounded text-xs font-medium text-hp-accent-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                >
                  View profile
                  <ExternalLink className="size-3" aria-hidden="true" />
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
