"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  FileText,
  Info,
  MinusCircle,
  ShieldCheck,
} from "lucide-react";

import { PipelineStageBadge } from "@/components/candidates/candidate-badges";
import { ScoreBadge, ScoreBar } from "@/components/matching/score-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatMatchedAt } from "@/lib/matching-api";
import {
  SCORING_WEIGHT_LABELS,
  type CandidateMatchItem,
  type ScoringWeightKey,
} from "@/lib/phase4-types";

export interface MatchDetailDrawerProps {
  match: CandidateMatchItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isLoadingDetail?: boolean;
}

function formatCriterionLabel(criterion: string): string {
  if (criterion in SCORING_WEIGHT_LABELS) {
    return SCORING_WEIGHT_LABELS[criterion as ScoringWeightKey];
  }
  return criterion
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function MatchDetailDrawer({
  match,
  open,
  onOpenChange,
  isLoadingDetail = false,
}: MatchDetailDrawerProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full gap-0 p-0 sm:max-w-2xl"
      >
        <SheetHeader className="border-b border-border px-6 py-4 pr-12">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <SheetTitle className="text-base font-semibold text-foreground">
                {match?.candidate_name || "Candidate match details"}
              </SheetTitle>
              <SheetDescription className="text-xs text-muted-foreground">
                {match?.candidate_title || "Rubric alignment & evidence review"}
                {match?.candidate_location
                  ? ` · ${match.candidate_location}`
                  : ""}
              </SheetDescription>
            </div>
            {match ? <ScoreBadge score={match.overall_score} /> : null}
          </div>

          {match ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <PipelineStageBadge stage={match.pipeline_stage} />
                <Badge variant="outline" className="tabular-nums">
                  Scoring {match.scoring_version}
                </Badge>
                {match.model_version ? (
                  <Badge variant="secondary" className="font-mono text-xs">
                    {match.model_version}
                  </Badge>
                ) : null}
                <span className="tabular-nums">
                  {formatMatchedAt(match.matched_at)}
                </span>
              </div>

              <Button asChild variant="outline" size="sm">
                <Link href={`/candidates/${match.candidate_id}`}>
                  View candidate profile
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          ) : null}
        </SheetHeader>

        <ScrollArea className="flex-1 px-6 py-5">
          {!match ? null : (
            <div className="space-y-6">
              {isLoadingDetail ? (
                <p className="text-xs text-muted-foreground">
                  Refreshing latest match record...
                </p>
              ) : null}

              <div
                className="rounded-xl border border-amber-200 bg-amber-50/70 p-4"
                role="note"
              >
                <div className="flex items-start gap-2.5">
                  <ShieldCheck
                    className="mt-0.5 size-4 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <div className="space-y-1 text-xs leading-relaxed text-muted-foreground">
                    <p className="font-semibold text-foreground">
                      Rubric evidence alignment — not hiring probability
                    </p>
                    <p>
                      This score measures deterministic rubric evidence alignment
                      against extracted profile and resume text. It does not
                      predict hiring probability or job performance. Recruiters
                      and hiring managers retain full evaluation and hiring
                      responsibility.
                    </p>
                    {match.limitations ? (
                      <p className="pt-1 text-foreground">
                        <strong className="font-medium text-foreground">
                          Match limitations:
                        </strong>{" "}
                        {match.limitations}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>

              <section className="space-y-2">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <Info className="size-4 text-hp-accent-text" aria-hidden="true" />
                  Explanation summary
                </div>
                <div className="rounded-xl border border-border bg-background p-4">
                  <ScoreBar
                    score={match.overall_score}
                    label="Overall rubric alignment"
                    className="mb-3"
                  />
                  <p className="text-sm leading-relaxed text-foreground">
                    {match.explanation ||
                      "No narrative explanation recorded for this match."}
                  </p>
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-foreground">
                  Per-criterion rubric breakdown
                </h3>
                {match.rubric_breakdown.length > 0 ? (
                  <div className="space-y-2.5">
                    {match.rubric_breakdown.map((item) => (
                      <div
                        key={item.criterion}
                        className="space-y-2 rounded-xl border border-border bg-card p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-foreground">
                              {formatCriterionLabel(item.criterion)}
                            </span>
                            <Badge variant="outline" className="tabular-nums">
                              Weight {(item.weight * 100).toFixed(0)}%
                            </Badge>
                          </div>
                          <div className="flex items-center gap-2 text-xs tabular-nums">
                            <span className="font-semibold text-foreground">
                              {item.raw_score.toFixed(1)} / 100
                            </span>
                            <span className="text-muted-foreground">
                              ({item.weighted_points.toFixed(2)} pts)
                            </span>
                          </div>
                        </div>
                        <ScoreBar score={item.raw_score} showValue={false} />
                        {item.rationale ? (
                          <p className="text-xs leading-relaxed text-muted-foreground">
                            {item.rationale}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    No per-criterion breakdown recorded.
                  </p>
                )}
              </section>

              <Separator />

              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-foreground">
                  Skills &amp; experience evidence
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5 rounded-xl border border-border bg-background p-3.5">
                    <p className="text-xs font-semibold text-foreground">
                      Matched required skills
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {match.required_skills_matched.length > 0 ? (
                        match.required_skills_matched.map((skill) => (
                          <Badge key={skill} variant="teal">
                            <CheckCircle2 className="size-3" />
                            {skill}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-xs text-muted-foreground">None</span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5 rounded-xl border border-border bg-background p-3.5">
                    <p className="text-xs font-semibold text-foreground">
                      Missing required skills
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {match.missing_required_skills.length > 0 ? (
                        match.missing_required_skills.map((skill) => (
                          <Badge
                            key={skill}
                            variant="outline"
                            className="border-red-200 bg-red-50 text-red-700"
                          >
                            <MinusCircle className="size-3" />
                            {skill}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-xs text-hp-teal-text">
                          No missing required skills
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {match.preferred_skills_matched.length > 0 ? (
                  <div className="space-y-1.5 rounded-xl border border-border bg-background p-3.5">
                    <p className="text-xs font-semibold text-foreground">
                      Preferred skills matched
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {match.preferred_skills_matched.map((skill) => (
                        <Badge key={skill} variant="accent">
                          {skill}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5 rounded-xl border border-border bg-card p-3.5">
                    <p className="text-xs font-semibold text-hp-teal-text">
                      Strengths
                    </p>
                    {match.strengths.length > 0 ? (
                      <ul className="space-y-1 text-xs leading-relaxed text-muted-foreground">
                        {match.strengths.map((item) => (
                          <li key={item}>• {item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-muted-foreground">None documented.</p>
                    )}
                  </div>

                  <div className="space-y-1.5 rounded-xl border border-border bg-card p-3.5">
                    <p className="flex items-center gap-1 text-xs font-semibold text-hp-warning-text">
                      <AlertTriangle className="size-3.5" aria-hidden="true" />
                      Gaps
                    </p>
                    {match.gaps.length > 0 ? (
                      <ul className="space-y-1 text-xs leading-relaxed text-muted-foreground">
                        {match.gaps.map((item) => (
                          <li key={item}>• {item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-muted-foreground">No gaps flagged.</p>
                    )}
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <FileText
                    className="size-4 text-hp-accent-text"
                    aria-hidden="true"
                  />
                  Source evidence citations
                </div>
                {match.evidence_citations.length > 0 ? (
                  <div className="space-y-2.5">
                    {match.evidence_citations.map((citation, idx) => (
                      <div
                        key={`${citation.source}-${idx}`}
                        className="rounded-xl border border-border bg-background p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5">
                          <span className="text-xs font-semibold text-foreground">
                            {citation.source}
                          </span>
                          {citation.criterion ? (
                            <Badge variant="outline" className="text-xs">
                              {formatCriterionLabel(citation.criterion)}
                            </Badge>
                          ) : null}
                        </div>
                        <blockquote className="border-l-2 border-hp-accent pl-3 text-xs leading-relaxed text-foreground">
                          {citation.snippet}
                        </blockquote>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground">
                    No verbatim source snippets were attached to this match
                    record.
                  </p>
                )}
              </section>
            </div>
          )}
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
