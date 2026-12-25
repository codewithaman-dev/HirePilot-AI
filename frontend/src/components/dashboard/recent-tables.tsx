"use client";

import Link from "next/link";
import { ArrowRight, MapPin, Sparkles, Users } from "lucide-react";

import { getScoreTone } from "@/lib/matching-api";
import {
  PIPELINE_STAGE_META,
  formatShortDateTime,
} from "@/components/dashboard/dashboard-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type {
  RecentCandidateSummary,
  RecentJobMatchSummary,
} from "@/lib/schemas";

export function RecentCandidatesCard({
  candidates,
}: {
  candidates: RecentCandidateSummary[];
}) {
  return (
    <Card className="h-full">
      <CardHeader className="border-b border-border">
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Recent Candidates</CardTitle>
            <CardDescription>
              Latest tenant-scoped talent profiles added to your workspace
            </CardDescription>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href="/candidates">
              View all
              <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {candidates.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-background p-6 text-center">
            <Users className="mx-auto size-5 text-muted-foreground" />
            <p className="mt-2 text-sm font-medium text-foreground">
              No candidates added yet
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Candidate profiles ingested from resumes or created in Phase 3 will appear here.
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Candidate</TableHead>
                <TableHead>Stage</TableHead>
                <TableHead>Location</TableHead>
                <TableHead className="text-right">Added</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {candidates.map((candidate) => {
                const stageMeta = PIPELINE_STAGE_META[
                  candidate.pipeline_stage
                ] ?? {
                  label: candidate.pipeline_stage,
                  badgeVariant: "secondary" as const,
                };

                return (
                  <TableRow key={candidate.id}>
                    <TableCell>
                      <div>
                        <p className="font-medium text-foreground">
                          {candidate.full_name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {candidate.current_title || "Role unspecified"}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={stageMeta.badgeVariant}>
                        {stageMeta.label}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {candidate.location ? (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="size-3" aria-hidden="true" />
                          {candidate.location}
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground">
                      {formatShortDateTime(candidate.created_at)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

export function RecentJobMatchesCard({
  matches,
}: {
  matches: RecentJobMatchSummary[];
}) {
  return (
    <Card className="h-full">
      <CardHeader className="border-b border-border">
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Recent Job Matches</CardTitle>
            <CardDescription>
              Latest rubric evaluations and model versions
            </CardDescription>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href="/matching">
              Matching
              <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {matches.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-background p-6 text-center">
            <Sparkles className="mx-auto size-5 text-muted-foreground" />
            <p className="mt-2 text-sm font-medium text-foreground">
              No job matches scored yet
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Evidence-cited rubric match scores will populate here as candidate-job evaluations run.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {matches.map((match) => (
              <li
                key={match.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background p-3.5"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="truncate text-sm font-medium text-foreground">
                    {match.candidate_name ||
                      `Candidate ${match.candidate_id.slice(0, 8)}`}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {match.job_title || `Job ${match.job_id.slice(0, 8)}`}
                    {match.model_version ? ` · ${match.model_version}` : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatShortDateTime(match.created_at)}
                  </p>
                </div>
                <Badge
                  variant={
                    getScoreTone(match.overall_score) === "high"
                      ? "teal"
                      : getScoreTone(match.overall_score) === "medium"
                        ? "accent"
                        : "secondary"
                  }
                  className="shrink-0 font-mono text-xs tabular-nums"
                >
                  {Math.round(match.overall_score)}%
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
