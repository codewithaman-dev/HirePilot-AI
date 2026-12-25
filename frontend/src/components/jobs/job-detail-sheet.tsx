"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Archive,
  Briefcase,
  CheckCircle2,
  Clock3,
  GraduationCap,
  MapPin,
  Pencil,
  Target,
  Trash2,
} from "lucide-react";

import { JobStatusBadge, formatJobDate } from "@/components/jobs/job-badges";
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
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { getJob, jobsQueryKeys } from "@/lib/jobs-api";
import {
  SCORING_WEIGHT_KEYS,
  SCORING_WEIGHT_LABELS,
  type JobDetailResponse,
  type JobSummary,
} from "@/lib/phase4-types";

export interface JobDetailSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  job: JobSummary | null;
  organizationId?: string;
  accessToken?: string;
  canWrite: boolean;
  canDelete: boolean;
  onEdit: (job: JobSummary) => void;
  onRequestArchive: (job: JobSummary) => void;
  onRequestDelete: (job: JobSummary) => void;
}

export function JobDetailSheet({
  open,
  onOpenChange,
  job,
  organizationId,
  accessToken,
  canWrite,
  canDelete,
  onEdit,
  onRequestArchive,
  onRequestDelete,
}: JobDetailSheetProps) {
  const detailQuery = useQuery<JobDetailResponse, ApiError>({
    queryKey: jobsQueryKeys.detail(organizationId, job?.id ?? "none"),
    queryFn: ({ signal }) =>
      getJob(job!.id, organizationId, { accessToken, signal }),
    enabled: open && Boolean(job?.id) && Boolean(accessToken),
    staleTime: 15_000,
  });

  const detailJob = detailQuery.data;
  const activeJob: JobSummary | null = detailJob ?? job;
  if (!activeJob) return null;

  const weights = activeJob.scoring_weights;
  const educationRequirements = detailJob?.education_requirements ?? [];
  const responsibilities = detailJob?.responsibilities ?? [];
  const descriptionText = detailJob?.description_text ?? "";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-2xl">
        <SheetHeader className="border-b border-border px-6 py-4">
          <div className="flex flex-wrap items-center gap-2.5 pr-8">
            <SheetTitle className="text-lg">{activeJob.title}</SheetTitle>
            <JobStatusBadge status={activeJob.status} />
            {activeJob.ai_analyzed_at ? (
              <Badge variant="accent" className="text-xs">
                JD analyzed
              </Badge>
            ) : null}
          </div>
          <SheetDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {activeJob.department ? (
              <span className="inline-flex items-center gap-1">
                <Briefcase className="size-3.5" aria-hidden="true" />
                {activeJob.department}
              </span>
            ) : null}
            {activeJob.location ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" aria-hidden="true" />
                {activeJob.location}
              </span>
            ) : null}
            {activeJob.employment_type ? (
              <span>{activeJob.employment_type}</span>
            ) : null}
            <span className="tabular-nums">
              {activeJob.match_count ?? 0} match
              {activeJob.match_count === 1 ? "" : "es"}
            </span>
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background px-6 py-3">
          <Button asChild variant="accent" size="sm">
            <Link href={`/matching?jobId=${encodeURIComponent(activeJob.id)}`}>
              <Target className="size-3.5" aria-hidden="true" />
              Match candidates
            </Link>
          </Button>

          <div className="flex flex-wrap items-center gap-2">
            {canWrite ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onEdit(activeJob)}
              >
                <Pencil className="size-3.5" aria-hidden="true" />
                Edit
              </Button>
            ) : null}
            {canWrite && activeJob.status !== "archived" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onRequestArchive(activeJob)}
              >
                <Archive className="size-3.5" aria-hidden="true" />
                Archive
              </Button>
            ) : null}
            {canDelete ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onRequestDelete(activeJob)}
                className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                Delete
              </Button>
            ) : null}
          </div>
        </div>

        <ScrollArea className="flex-1 px-6 py-5">
          {detailQuery.isLoading && !detailQuery.data ? (
            <div className="space-y-4">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          ) : (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-white p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-foreground">
                      Mandatory skills
                    </h3>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {activeJob.required_skills.length}
                    </span>
                  </div>
                  {activeJob.required_skills.length === 0 ? (
                    <p className="mt-2.5 text-xs text-muted-foreground">
                      No mandatory skills specified.
                    </p>
                  ) : (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {activeJob.required_skills.map((skill) => (
                        <Badge key={skill} variant="default">
                          {skill}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-border bg-white p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-foreground">
                      Preferred skills
                    </h3>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {activeJob.preferred_skills.length}
                    </span>
                  </div>
                  {activeJob.preferred_skills.length === 0 ? (
                    <p className="mt-2.5 text-xs text-muted-foreground">
                      No preferred skills specified.
                    </p>
                  ) : (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {activeJob.preferred_skills.map((skill) => (
                        <Badge key={skill} variant="secondary">
                          {skill}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-background p-3.5">
                  <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <Clock3 className="size-3.5 text-hp-accent-text" aria-hidden="true" />
                    Minimum experience
                  </div>
                  <p className="mt-1 text-sm font-semibold text-foreground tabular-nums">
                    {typeof activeJob.minimum_experience === "number"
                      ? `${activeJob.minimum_experience}+ years`
                      : "Not specified"}
                  </p>
                </div>

                <div className="rounded-lg border border-border bg-background p-3.5">
                  <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <GraduationCap
                      className="size-3.5 text-hp-teal-text"
                      aria-hidden="true"
                    />
                    Education requirements
                  </div>
                  {educationRequirements.length === 0 ? (
                    <p className="mt-1 text-sm text-muted-foreground">Not specified</p>
                  ) : (
                    <ul className="mt-1 space-y-1 text-xs text-foreground">
                      {educationRequirements.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-foreground">
                  Weighted scoring rubric
                </h3>
                <div className="space-y-2.5 rounded-lg border border-border bg-white p-4">
                  {SCORING_WEIGHT_KEYS.map((key) => {
                    const pct = Math.round((weights[key] ?? 0) * 100);
                    return (
                      <div key={key} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-foreground">
                            {SCORING_WEIGHT_LABELS[key]}
                          </span>
                          <span className="font-semibold text-foreground tabular-nums">
                            {pct}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-hp-accent"
                            style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {responsibilities.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    Key responsibilities
                  </h3>
                  <ul className="space-y-1.5 rounded-lg border border-border bg-white p-4 text-sm text-foreground">
                    {responsibilities.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <CheckCircle2
                          className="mt-0.5 size-3.5 shrink-0 text-hp-teal-text"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <Separator />

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <h3 className="text-sm font-semibold text-foreground">
                    Full job description
                  </h3>
                  <span>
                    Created {formatJobDate(activeJob.created_at)}
                    {activeJob.ai_analyzed_at
                      ? ` · Analyzed ${formatJobDate(activeJob.ai_analyzed_at)}`
                      : ""}
                  </span>
                </div>
                <div className="rounded-lg border border-border bg-background p-4 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                  {descriptionText || "No description text provided."}
                </div>
              </div>
            </div>
          )}
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
