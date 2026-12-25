"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
  Columns3,
  Minus,
  XCircle,
} from "lucide-react";

import { PipelineStageBadge } from "@/components/candidates/candidate-badges";
import { ScoreBadge, ScoreBar } from "@/components/matching/score-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { buildCandidateComparisonData } from "@/lib/matching-api";
import type { CandidateMatchItem } from "@/lib/phase4-types";
import { cn } from "@/lib/utils";

export interface CandidateComparisonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  candidates: CandidateMatchItem[];
  jobTitle?: string;
}

export function CandidateComparisonDialog({
  open,
  onOpenChange,
  candidates,
  jobTitle,
}: CandidateComparisonDialogProps) {
  const comparison = buildCandidateComparisonData(candidates);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] p-0 sm:max-w-5xl">
        <DialogHeader className="border-b border-border px-6 py-4">
          <div className="flex items-center gap-2">
            <Columns3 className="size-4 text-hp-accent-text" aria-hidden="true" />
            <DialogTitle className="text-base font-semibold text-foreground">
              Side-by-side candidate comparison
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            {jobTitle
              ? `Comparing ${comparison.candidates.length} candidates against "${jobTitle}" rubric evidence.`
              : `Comparing ${comparison.candidates.length} ranked candidates across rubric criteria.`}
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[calc(90vh-92px)] px-6 py-5">
          <div className="space-y-6">
            <div
              className={
                comparison.candidates.length >= 3
                  ? "grid grid-cols-1 gap-4 md:grid-cols-3"
                  : comparison.candidates.length === 2
                    ? "grid grid-cols-1 gap-4 md:grid-cols-2"
                    : "grid grid-cols-1 gap-4"
              }
            >
              {comparison.candidates.map((candidate) => (
                <div
                  key={candidate.candidate_id}
                  className="space-y-3 rounded-xl border border-border bg-background p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`/candidates/${candidate.candidate_id}`}
                        className="inline-flex items-center gap-1 text-sm font-semibold text-foreground hover:text-hp-accent-text hover:underline"
                      >
                        <span className="truncate">
                          {candidate.candidate_name || "Unnamed candidate"}
                        </span>
                        <ArrowUpRight className="size-3.5 shrink-0" />
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {candidate.candidate_title || "No title recorded"}
                      </p>
                    </div>
                    <ScoreBadge score={candidate.overall_score} />
                  </div>

                  <ScoreBar score={candidate.overall_score} showValue={false} />

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <PipelineStageBadge stage={candidate.pipeline_stage} />
                    <span className="tabular-nums">
                      {typeof candidate.years_experience === "number"
                        ? `${candidate.years_experience} yrs exp`
                        : "Exp N/A"}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-foreground">
                Component rubric scores
              </h3>
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-border bg-background text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Criterion</th>
                      {comparison.candidates.map((candidate) => (
                        <th
                          key={candidate.candidate_id}
                          className="px-4 py-2.5 font-semibold text-foreground"
                        >
                          {candidate.candidate_name || "Unnamed candidate"}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-card">
                    {comparison.rubricRows.map((row) => (
                      <tr key={row.criterion}>
                        <td className="px-4 py-3 font-medium text-foreground">
                          {row.label}
                        </td>
                        {comparison.candidates.map((candidate) => {
                          const cell = row.cells[candidate.candidate_id];
                          const isTop =
                            cell?.rawScore !== null &&
                            row.highestRawScore !== null &&
                            cell.rawScore === row.highestRawScore &&
                            row.highestRawScore > 0;
                          return (
                            <td
                              key={candidate.candidate_id}
                              className="px-4 py-3 align-top"
                            >
                              {cell?.rawScore !== null ? (
                                <div className="space-y-1">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={cn(
                                        "font-semibold tabular-nums",
                                        isTop
                                          ? "text-hp-teal-text"
                                          : "text-foreground"
                                      )}
                                    >
                                      {cell.rawScore.toFixed(1)}/100
                                    </span>
                                    {cell.weightedPoints !== null ? (
                                      <span className="text-xs text-muted-foreground tabular-nums">
                                        ({cell.weightedPoints.toFixed(2)} pts)
                                      </span>
                                    ) : null}
                                  </div>
                                  {cell.rationale ? (
                                    <p className="text-xs leading-snug text-muted-foreground">
                                      {cell.rationale}
                                    </p>
                                  ) : null}
                                </div>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-foreground">
                Required skills coverage
              </h3>
              {comparison.requiredSkillsMatrix.length > 0 ? (
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-border bg-background text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">
                          Required skill
                        </th>
                        {comparison.candidates.map((candidate) => (
                          <th
                            key={candidate.candidate_id}
                            className="px-4 py-2.5 font-semibold text-foreground"
                          >
                            {candidate.candidate_name || "Unnamed candidate"}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-card">
                      {comparison.requiredSkillsMatrix.map((row) => (
                        <tr key={row.skill}>
                          <td className="px-4 py-2.5 font-medium text-foreground">
                            {row.skill}
                          </td>
                          {comparison.candidates.map((candidate) => {
                            const status =
                              row.statuses[candidate.candidate_id] ??
                              "not_listed";
                            return (
                              <td
                                key={candidate.candidate_id}
                                className="px-4 py-2.5"
                              >
                                {status === "matched" ? (
                                  <Badge variant="teal">
                                    <CheckCircle2 className="size-3" />
                                    Matched
                                  </Badge>
                                ) : status === "missing" ? (
                                  <Badge
                                    variant="outline"
                                    className="border-red-200 bg-red-50 text-red-700"
                                  >
                                    <XCircle className="size-3" />
                                    Missing
                                  </Badge>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-muted-foreground">
                                    <Minus className="size-3" />
                                    Not listed
                                  </span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No required skills listed on this job rubric.
                </p>
              )}
            </section>

            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-foreground">
                Experience, strengths, and gaps
              </h3>
              <div
                className={cn(
                  "grid grid-cols-1 gap-4",
                  comparison.candidates.length === 2
                    ? "md:grid-cols-2"
                    : comparison.candidates.length >= 3
                      ? "md:grid-cols-2 lg:grid-cols-3"
                      : ""
                )}
              >
                {comparison.candidates.map((candidate) => (
                  <div
                    key={candidate.candidate_id}
                    className="space-y-3 rounded-xl border border-border bg-card p-4"
                  >
                    <p className="text-xs font-semibold text-foreground">
                      {candidate.candidate_name || "Unnamed candidate"}
                    </p>

                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-muted-foreground">
                        Experience evidence
                      </p>
                      {candidate.experience_evidence.length > 0 ? (
                        <ul className="space-y-1 text-xs text-muted-foreground">
                          {candidate.experience_evidence.map((item) => (
                            <li key={item}>• {item}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-muted-foreground">None documented</p>
                      )}
                    </div>

                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-hp-teal-text">
                        Strengths
                      </p>
                      {candidate.strengths.length > 0 ? (
                        <ul className="space-y-1 text-xs text-muted-foreground">
                          {candidate.strengths.map((item) => (
                            <li key={item}>• {item}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-muted-foreground">None listed</p>
                      )}
                    </div>

                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-hp-warning-text">
                        Gaps
                      </p>
                      {candidate.gaps.length > 0 ? (
                        <ul className="space-y-1 text-xs text-muted-foreground">
                          {candidate.gaps.map((item) => (
                            <li key={item}>• {item}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-muted-foreground">None flagged</p>
                      )}
                    </div>

                    <div className="pt-1">
                      <Button asChild variant="outline" size="sm" className="w-full">
                        <Link href={`/candidates/${candidate.candidate_id}`}>
                          Open candidate profile
                          <ArrowUpRight className="size-3.5" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
