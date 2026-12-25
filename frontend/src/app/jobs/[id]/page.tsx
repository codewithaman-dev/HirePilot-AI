"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowLeft,
  Briefcase,
  CheckCircle2,
  Clock3,
  GraduationCap,
  Lock,
  MapPin,
  Pencil,
  ShieldCheck,
  Target,
  Trash2,
} from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";

import { JobStatusBadge, formatJobDate } from "@/components/jobs/job-badges";
import { AppShell } from "@/components/layout/app-shell";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  hasWorkspacePermission,
  useWorkspace,
} from "@/hooks/use-workspace";
import { ApiError } from "@/lib/api";
import {
  archiveJob,
  deleteJob,
  getJob,
  jobsQueryKeys,
} from "@/lib/jobs-api";
import {
  SCORING_WEIGHT_KEYS,
  SCORING_WEIGHT_LABELS,
  type JobDetailResponse,
} from "@/lib/phase4-types";

const JobFormSheet = dynamic(
  () =>
    import("@/components/jobs/job-form-sheet").then((mod) => mod.JobFormSheet),
  { ssr: false }
);

export default function JobDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const workspace = useWorkspace();

  const jobId = typeof params?.id === "string" ? params.id : "";
  const [editOpen, setEditOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isMutating, setIsMutating] = useState(false);

  const profile = workspace.profile;
  const organizationId = profile?.organization_id;
  const accessToken = workspace.session?.access_token;

  const canRead = hasWorkspacePermission(profile, "jobs", "read");
  const canWrite = hasWorkspacePermission(profile, "jobs", "write");
  const canDelete = hasWorkspacePermission(profile, "jobs", "delete");

  const canQuery =
    workspace.configured &&
    Boolean(accessToken) &&
    Boolean(profile) &&
    !workspace.needsOnboarding &&
    !workspace.isSuspended &&
    canRead &&
    Boolean(jobId);

  const jobQuery = useQuery<JobDetailResponse, ApiError>({
    queryKey: jobsQueryKeys.detail(organizationId, jobId),
    queryFn: ({ signal }) =>
      getJob(jobId, organizationId, { accessToken, signal }),
    enabled: canQuery,
    staleTime: 15_000,
  });

  const job = jobQuery.data;

  async function handleConfirmArchive() {
    if (!job || !canWrite) return;
    setIsMutating(true);
    try {
      await archiveJob(job.id, organizationId, { accessToken });
      await queryClient.invalidateQueries({ queryKey: jobsQueryKeys.lists() });
      await queryClient.invalidateQueries({
        queryKey: jobsQueryKeys.detail(organizationId, job.id),
      });
      await queryClient.invalidateQueries({
        queryKey: ["dashboard", "overview"],
      });
      toast.success(`Archived "${job.title}"`);
      setArchiveOpen(false);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Failed to archive job requisition."
      );
    } finally {
      setIsMutating(false);
    }
  }

  async function handleConfirmDelete() {
    if (!job || !canDelete) return;
    setIsMutating(true);
    try {
      await deleteJob(job.id, organizationId, { accessToken });
      await queryClient.invalidateQueries({ queryKey: jobsQueryKeys.lists() });
      await queryClient.invalidateQueries({
        queryKey: ["dashboard", "overview"],
      });
      toast.success(`Deleted "${job.title}"`);
      setDeleteOpen(false);
      router.push("/jobs");
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Failed to delete job requisition."
      );
    } finally {
      setIsMutating(false);
    }
  }

  const metaLine = job
    ? [
        job.department,
        job.location,
        job.employment_type,
        `${job.match_count ?? 0} match${job.match_count === 1 ? "" : "es"}`,
      ]
        .filter(Boolean)
        .join(" · ")
    : undefined;

  return (
    <AppShell>
      {workspace.authLoading || workspace.profileLoading ? (
        <LoadingSkeleton variant="page" />
      ) : !workspace.configured ? (
        <EmptyState
          headingAs="h1"
          icon={Lock}
          badge="Configuration required"
          title="Configure Supabase to view job details"
          description="Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to frontend/.env.local to authenticate and inspect tenant job requisitions."
        />
      ) : !workspace.user ? (
        <EmptyState
          headingAs="h1"
          icon={ShieldCheck}
          badge="Authentication required"
          title="Sign in to view this job requisition"
          description="Sign in with your organization account to inspect role requirements, scoring weights, and candidate matches."
          action={
            <Button asChild variant="accent">
              <Link href={`/login?next=/jobs/${encodeURIComponent(jobId)}`}>
                Sign in
              </Link>
            </Button>
          }
        />
      ) : workspace.isSuspended ? (
        <ErrorState
          title="Organization membership suspended"
          message="Your access to this workspace is currently suspended."
        />
      ) : workspace.needsOnboarding || !profile ? (
        <EmptyState
          headingAs="h1"
          icon={ShieldCheck}
          badge="Onboarding required"
          title="Complete workspace onboarding"
          description="Create or join an organization workspace before viewing job requisitions."
          action={
            <Button asChild variant="accent">
              <Link href="/onboarding">Complete onboarding</Link>
            </Button>
          }
        />
      ) : !canRead ? (
        <ErrorState
          title="Access restricted"
          message="Your current role does not have permission to view job requisitions."
        />
      ) : jobQuery.isLoading ? (
        <LoadingSkeleton variant="page" />
      ) : jobQuery.isError ? (
        <div className="space-y-4">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="-ml-2 text-muted-foreground"
          >
            <Link href="/jobs">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to Jobs
            </Link>
          </Button>
          <ErrorState
            title="Unable to load job requisition"
            message={jobQuery.error.message}
            code={jobQuery.error.code}
            requestId={jobQuery.error.requestId}
            onRetry={() => {
              void jobQuery.refetch();
            }}
            isRetrying={jobQuery.isFetching}
          />
        </div>
      ) : !job ? (
        <EmptyState
          headingAs="h1"
          icon={Briefcase}
          title="Job requisition not found"
          description="This requisition may have been deleted or belongs to a different organization."
          action={
            <Button asChild variant="outline">
              <Link href="/jobs">Back to Jobs</Link>
            </Button>
          }
        />
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          className="space-y-6"
        >
          <div className="rounded-xl border border-border bg-card p-5">
            <PageHeader
              title={job.title}
              description={metaLine}
              breadcrumbs={[
                { label: "Dashboard", href: "/dashboard" },
                { label: "Jobs", href: "/jobs" },
                { label: job.title },
              ]}
              badge={
                <div className="flex flex-wrap items-center gap-2">
                  <JobStatusBadge status={job.status} />
                  {job.ai_analyzed_at ? (
                    <Badge variant="accent">JD analyzed</Badge>
                  ) : null}
                </div>
              }
              actions={
                <>
                  <Button asChild variant="accent" size="sm">
                    <Link href={`/matching?jobId=${encodeURIComponent(job.id)}`}>
                      <Target className="size-3.5" aria-hidden="true" />
                      Match candidates
                    </Link>
                  </Button>
                  {canWrite ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditOpen(true)}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      Edit
                    </Button>
                  ) : null}
                  {canWrite && job.status !== "archived" ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setArchiveOpen(true)}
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
                      onClick={() => setDeleteOpen(true)}
                      className="border-hp-error/30 text-hp-error-text hover:bg-hp-error-soft"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      Delete
                    </Button>
                  ) : null}
                </>
              }
            />
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <Card className="border-border bg-card">
              <CardContent className="pt-5 pb-5">
                <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Clock3
                    className="size-3.5 text-hp-accent-text"
                    aria-hidden="true"
                  />
                  Minimum experience
                </div>
                <p className="mt-1.5 text-lg font-semibold text-foreground tabular-nums">
                  {typeof job.minimum_experience === "number"
                    ? `${job.minimum_experience}+ years`
                    : "Not specified"}
                </p>
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardContent className="pt-5 pb-5">
                <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <MapPin
                    className="size-3.5 text-hp-teal-text"
                    aria-hidden="true"
                  />
                  Location &amp; type
                </div>
                <p className="mt-1.5 text-sm font-semibold text-foreground">
                  {[job.location, job.employment_type]
                    .filter(Boolean)
                    .join(" · ") || "Not specified"}
                </p>
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardContent className="pt-5 pb-5">
                <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <GraduationCap
                    className="size-3.5 text-hp-teal-text"
                    aria-hidden="true"
                  />
                  Education
                </div>
                {job.education_requirements.length === 0 ? (
                  <p className="mt-1.5 text-sm text-muted-foreground">
                    Not specified
                  </p>
                ) : (
                  <ul className="mt-1.5 space-y-1 text-xs text-foreground">
                    {job.education_requirements.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 xl:grid-cols-12">
            <div className="space-y-6 xl:col-span-7">
              <div className="grid gap-4 sm:grid-cols-2">
                <Card className="border-border bg-card">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-sm font-semibold text-foreground">
                        Mandatory skills
                      </CardTitle>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {job.required_skills.length}
                      </span>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {job.required_skills.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No mandatory skills specified.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {job.required_skills.map((skill) => (
                          <Badge key={skill} variant="default">
                            {skill}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="border-border bg-card">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-sm font-semibold text-foreground">
                        Preferred skills
                      </CardTitle>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {job.preferred_skills.length}
                      </span>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {job.preferred_skills.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No preferred skills specified.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {job.preferred_skills.map((skill) => (
                          <Badge key={skill} variant="secondary">
                            {skill}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              {job.responsibilities.length > 0 ? (
                <Card className="border-border bg-card">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold text-foreground">
                      Key responsibilities
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-2 text-sm text-foreground">
                      {job.responsibilities.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <CheckCircle2
                            className="mt-0.5 size-4 shrink-0 text-hp-teal-text"
                            aria-hidden="true"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              ) : null}

              <Card className="border-border bg-card">
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-sm font-semibold text-foreground">
                      Full job description
                    </CardTitle>
                    <span className="text-xs text-muted-foreground">
                      Created {formatJobDate(job.created_at)}
                      {job.ai_analyzed_at
                        ? ` · Analyzed ${formatJobDate(job.ai_analyzed_at)}`
                        : ""}
                    </span>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="rounded-lg border border-border bg-background p-4 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                    {job.description_text || "No description text provided."}
                  </div>
                </CardContent>
              </Card>
            </div>

            <div className="space-y-6 xl:col-span-5">
              <Card className="border-border bg-card">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-foreground">
                    Weighted scoring rubric
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {SCORING_WEIGHT_KEYS.map((key) => {
                    const pct = Math.round((job.scoring_weights[key] ?? 0) * 100);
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
                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-hp-accent"
                            style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>

              <Button asChild variant="outline" className="w-full">
                <Link href="/jobs">
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  Back to Jobs &amp; Rubrics
                </Link>
              </Button>
            </div>
          </div>

          {canWrite ? (
            <JobFormSheet
              open={editOpen}
              onOpenChange={setEditOpen}
              job={job}
              organizationId={organizationId}
              accessToken={accessToken}
              onSaved={() => {
                void jobQuery.refetch();
              }}
            />
          ) : null}

          <ConfirmDialog
            open={archiveOpen}
            onOpenChange={setArchiveOpen}
            title="Archive job requisition?"
            description={`Move "${job.title}" to archived status? Existing candidate match records are preserved and can still be viewed.`}
            confirmLabel="Archive job"
            isConfirming={isMutating}
            onConfirm={handleConfirmArchive}
          />

          <ConfirmDialog
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            title="Delete job requisition?"
            description={`Permanently delete "${job.title}" and all associated candidate match scores in this organization? This action cannot be undone.`}
            confirmLabel="Delete job"
            destructive
            isConfirming={isMutating}
            onConfirm={handleConfirmDelete}
          />
        </motion.div>
      )}
    </AppShell>
  );
}
