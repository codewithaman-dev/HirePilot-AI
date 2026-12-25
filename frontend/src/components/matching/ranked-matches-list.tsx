"use client";

import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Columns3,
  Eye,
  MapPin,
  MinusCircle,
  Briefcase,
} from "lucide-react";
import { motion } from "motion/react";

import { PipelineStageBadge } from "@/components/candidates/candidate-badges";
import { ScoreBadge, ScoreBar } from "@/components/matching/score-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  MAX_COMPARISON_CANDIDATES,
  MIN_COMPARISON_CANDIDATES,
  formatMatchedAt,
} from "@/lib/matching-api";
import type { CandidateMatchItem } from "@/lib/phase4-types";
import { cn } from "@/lib/utils";

export interface RankedMatchesListProps {
  matches: CandidateMatchItem[];
  selectedCandidateIds: string[];
  onToggleCompare: (candidateId: string) => void;
  onClearCompare: () => void;
  onOpenCompare: () => void;
  onInspectMatch: (match: CandidateMatchItem) => void;
}

export function RankedMatchesList({
  matches,
  selectedCandidateIds,
  onToggleCompare,
  onClearCompare,
  onOpenCompare,
  onInspectMatch,
}: RankedMatchesListProps) {
  const selectedCount = selectedCandidateIds.length;
  const canCompare = selectedCount >= MIN_COMPARISON_CANDIDATES;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-background px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Columns3 className="size-4 text-hp-accent-text" aria-hidden="true" />
          <span>
            Select{" "}
            <strong className="text-foreground tabular-nums">
              {MIN_COMPARISON_CANDIDATES}–{MAX_COMPARISON_CANDIDATES}
            </strong>{" "}
            candidates to compare component scores, skills, strengths, and gaps
            side-by-side.
          </span>
          {selectedCount > 0 ? (
            <Badge variant="accent" className="tabular-nums">
              {selectedCount} / {MAX_COMPARISON_CANDIDATES} selected
            </Badge>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {selectedCount > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClearCompare}
            >
              Clear selection
            </Button>
          ) : null}
          <Button
            type="button"
            variant={canCompare ? "accent" : "outline"}
            size="sm"
            disabled={!canCompare}
            onClick={onOpenCompare}
          >
            <Columns3 className="size-3.5" aria-hidden="true" />
            Compare candidates ({selectedCount}/{MAX_COMPARISON_CANDIDATES})
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        {matches.map((match, index) => {
          const isSelected = selectedCandidateIds.includes(match.candidate_id);
          const selectionDisabled =
            !isSelected && selectedCount >= MAX_COMPARISON_CANDIDATES;
          const displayName = match.candidate_name || "Unnamed candidate";

          return (
            <motion.div
              key={match.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.16,
                delay: Math.min(index * 0.03, 0.18),
                ease: "easeOut",
              }}
            >
              <Card
                className={cn(
                  "border-border bg-card transition-colors",
                  isSelected && "border-hp-accent ring-1 ring-ring/20"
                )}
              >
                <CardContent className="space-y-4 p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex min-w-0 items-start gap-3.5">
                      <div className="flex flex-col items-center gap-2 pt-0.5">
                        <span className="inline-flex h-7 min-w-8 items-center justify-center rounded-md border border-border bg-background px-2 text-xs font-semibold text-foreground tabular-nums">
                          #{index + 1}
                        </span>
                        <label
                          className={cn(
                            "flex items-center gap-1.5 text-xs font-medium",
                            selectionDisabled
                              ? "cursor-not-allowed text-muted-foreground"
                              : "cursor-pointer text-muted-foreground"
                          )}
                          title={
                            selectionDisabled
                              ? `Maximum ${MAX_COMPARISON_CANDIDATES} candidates can be compared`
                              : "Select for side-by-side comparison"
                          }
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={selectionDisabled}
                            onChange={() => onToggleCompare(match.candidate_id)}
                            aria-label={`Select ${displayName} for comparison`}
                            className="size-4 rounded border-border accent-hp-accent"
                          />
                          Compare
                        </label>
                      </div>

                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/candidates/${match.candidate_id}`}
                            className="truncate text-base font-semibold text-foreground hover:text-hp-accent-text hover:underline"
                          >
                            {displayName}
                          </Link>
                          <PipelineStageBadge stage={match.pipeline_stage} />
                          <Badge
                            variant="outline"
                            className="text-xs text-muted-foreground tabular-nums"
                          >
                            {match.scoring_version}
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          {match.candidate_title ? (
                            <span className="inline-flex items-center gap-1 text-foreground">
                              <Briefcase
                                className="size-3.5 text-muted-foreground"
                                aria-hidden="true"
                              />
                              {match.candidate_title}
                            </span>
                          ) : null}
                          {match.candidate_location ? (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="size-3.5" aria-hidden="true" />
                              {match.candidate_location}
                            </span>
                          ) : null}
                          {typeof match.years_experience === "number" ? (
                            <span className="tabular-nums">
                              {match.years_experience} yrs experience
                            </span>
                          ) : null}
                          <span className="tabular-nums">
                            Matched {formatMatchedAt(match.matched_at)}
                          </span>
                        </div>

                        {match.explanation ? (
                          <p className="text-sm leading-relaxed text-muted-foreground">
                            {match.explanation}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col gap-3 lg:w-64 lg:items-end">
                      <div className="w-full space-y-2 rounded-lg border border-border bg-background p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-muted-foreground">
                            Rubric score
                          </span>
                          <ScoreBadge score={match.overall_score} />
                        </div>
                        <ScoreBar
                          score={match.overall_score}
                          showValue={false}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => onInspectMatch(match)}
                        >
                          <Eye className="size-3.5" aria-hidden="true" />
                          Inspect details
                        </Button>
                        <Button asChild variant="ghost" size="sm">
                          <Link href={`/candidates/${match.candidate_id}`}>
                            Profile
                            <ArrowUpRight
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          </Link>
                        </Button>
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-3 border-t border-border pt-3.5 md:grid-cols-3">
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-foreground">
                        Matched required skills (
                        <span className="tabular-nums">
                          {match.required_skills_matched.length}
                        </span>
                        )
                      </p>
                      {match.required_skills_matched.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {match.required_skills_matched.map((skill) => (
                            <Badge key={skill} variant="teal">
                              <CheckCircle2
                                className="size-3"
                                aria-hidden="true"
                              />
                              {skill}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          No required skills matched.
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-foreground">
                        Missing required skills (
                        <span className="tabular-nums">
                          {match.missing_required_skills.length}
                        </span>
                        )
                      </p>
                      {match.missing_required_skills.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {match.missing_required_skills.map((skill) => (
                            <Badge
                              key={skill}
                              variant="outline"
                              className="border-red-200 bg-red-50 text-red-700"
                            >
                              <MinusCircle
                                className="size-3"
                                aria-hidden="true"
                              />
                              {skill}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-hp-teal-text">
                          All required skills evidenced.
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-foreground">
                        Preferred skills matched (
                        <span className="tabular-nums">
                          {match.preferred_skills_matched.length}
                        </span>
                        )
                      </p>
                      {match.preferred_skills_matched.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {match.preferred_skills_matched.map((skill) => (
                            <Badge key={skill} variant="accent">
                              {skill}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          None matched from preferred list.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-3 border-t border-border pt-3.5 md:grid-cols-3">
                    <div className="space-y-1 rounded-lg bg-background p-3">
                      <p className="text-xs font-semibold text-foreground">
                        Experience evidence
                      </p>
                      {match.experience_evidence.length > 0 ? (
                        <ul className="space-y-1 text-xs leading-relaxed text-muted-foreground">
                          {match.experience_evidence.slice(0, 3).map((item) => (
                            <li key={item}>• {item}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          No experience evidence recorded.
                        </p>
                      )}
                    </div>

                    <div className="space-y-1 rounded-lg bg-background p-3">
                      <p className="text-xs font-semibold text-hp-teal-text">
                        Key strengths
                      </p>
                      {match.strengths.length > 0 ? (
                        <ul className="space-y-1 text-xs leading-relaxed text-muted-foreground">
                          {match.strengths.slice(0, 3).map((item) => (
                            <li key={item}>• {item}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          No specific strengths highlighted.
                        </p>
                      )}
                    </div>

                    <div className="space-y-1 rounded-lg bg-background p-3">
                      <p className="flex items-center gap-1 text-xs font-semibold text-hp-warning-text">
                        <AlertCircle className="size-3.5" aria-hidden="true" />
                        Documented gaps
                      </p>
                      {match.gaps.length > 0 ? (
                        <ul className="space-y-1 text-xs leading-relaxed text-muted-foreground">
                          {match.gaps.slice(0, 3).map((item) => (
                            <li key={item}>• {item}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          No gaps flagged against rubric.
                        </p>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
