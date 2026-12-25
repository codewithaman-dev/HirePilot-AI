"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Briefcase,
  Clock,
  Download,
  FileJson,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";

import { JobStatusBadge } from "@/components/jobs/job-badges";
import { AppShell } from "@/components/layout/app-shell";
import { CandidateComparisonDialog } from "@/components/matching/candidate-comparison-dialog";
import { MatchDetailDrawer } from "@/components/matching/match-detail-drawer";
import {
  MatchingFiltersBar,
  parseMatchSortOption,
  type MatchSortOptionValue,
} from "@/components/matching/matching-filters-bar";
import { RankedMatchesList } from "@/components/matching/ranked-matches-list";
import {
  ScoringWeightsEditor,
  getDefaultWeightPercentages,
} from "@/components/matching/scoring-weights-editor";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  hasWorkspacePermission,
  useWorkspace,
} from "@/hooks/use-workspace";
import { ApiError } from "@/lib/api";
import { jobsQueryKeys, listJobs } from "@/lib/jobs-api";
import {
  MAX_COMPARISON_CANDIDATES,
  exportJobMatches,
  formatMatchedAt,
  getJobMatches,
  getMatchDetail,
  matchingQueryKeys,
  runJobMatching,
  toggleComparisonSelection,
  toNormalizedScoringWeights,
  toWeightPercentages,
  type MatchExportFormat,
  type ScoringWeightPercentages,
} from "@/lib/matching-api";
import {
  DEFAULT_SCORING_WEIGHTS,
  type CandidateMatchItem,
  type JobListResponse,
  type MatchListResponse,
} from "@/lib/phase4-types";

function MatchingWorkspaceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const workspace = useWorkspace();
  const queryClient = useQueryClient();

  const urlJobId = searchParams.get("jobId") ?? "";

  const [manualJobSelection, setManualJobSelection] = useState<{
    fromUrl: string;
    jobId: string;
  } | null>(null);
  const [weightOverrides, setWeightOverrides] = useState<{
    jobId: string;
    weights: ScoringWeightPercentages;
  } | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [skillInput, setSkillInput] = useState("");
  const [debouncedSkill, setDebouncedSkill] = useState("");
  const [minScoreInput, setMinScoreInput] = useState("");
  const [debouncedMinScore, setDebouncedMinScore] = useState<number | null>(
    null
  );
  const [sortValue, setSortValue] = useState<MatchSortOptionValue>(
    "overall_score:desc"
  );

  const [isRunningMatch, setIsRunningMatch] = useState(false);
  const [exportingFormat, setExportingFormat] =
    useState<MatchExportFormat | null>(null);
  const [compareSelection, setCompareSelection] = useState<{
    jobId: string;
    ids: string[];
  }>({ jobId: "", ids: [] });
  const [compareOpen, setCompareOpen] = useState(false);
  const [inspectedState, setInspectedState] = useState<{
    jobId: string;
    match: CandidateMatchItem | null;
  }>({ jobId: "", match: null });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSkill(skillInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [skillInput]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const trimmed = minScoreInput.trim();
      if (!trimmed) {
        setDebouncedMinScore(null);
        return;
      }
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) {
        setDebouncedMinScore(Math.min(100, Math.max(0, parsed)));
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [minScoreInput]);

  const profile = workspace.profile;
  const organizationId = profile?.organization_id;
  const accessToken = workspace.session?.access_token;

  const canReadJobs = hasWorkspacePermission(profile, "jobs", "read");
  const canReadMatches = hasWorkspacePermission(profile, "candidates", "read");
  const canRunMatching = hasWorkspacePermission(profile, "candidates", "write");

  const canQuery =
    workspace.configured &&
    Boolean(accessToken) &&
    Boolean(profile) &&
    !workspace.needsOnboarding &&
    !workspace.isSuspended &&
    canReadMatches &&
    canReadJobs;

  const jobsQuery = useQuery<JobListResponse, ApiError>({
    queryKey: jobsQueryKeys.list(organizationId, {
      page: 1,
      pageSize: 100,
      sortBy: "updated_at",
      sortOrder: "desc",
    }),
    queryFn: ({ signal }) =>
      listJobs({
        page: 1,
        pageSize: 100,
        sortBy: "updated_at",
        sortOrder: "desc",
        organizationId,
        accessToken,
        signal,
      }),
    enabled: canQuery,
    staleTime: 20_000,
  });

  const jobs = useMemo(() => jobsQuery.data?.items ?? [], [jobsQuery.data]);

  const activeJobId = useMemo(() => {
    if (
      manualJobSelection &&
      manualJobSelection.fromUrl === urlJobId &&
      jobs.some((job) => job.id === manualJobSelection.jobId)
    ) {
      return manualJobSelection.jobId;
    }
    if (urlJobId) {
      return urlJobId;
    }
    const openJob = jobs.find((job) => job.status === "open");
    return openJob?.id ?? jobs[0]?.id ?? "";
  }, [manualJobSelection, urlJobId, jobs]);

  const selectedJob = useMemo(
    () => jobs.find((job) => job.id === activeJobId) ?? null,
    [jobs, activeJobId]
  );

  const [weightsOpen, setWeightsOpen] = useState<boolean>(false);

  const { sortBy, sortOrder } = parseMatchSortOption(sortValue);

  const matchFilters = useMemo(
    () => ({
      minScore: debouncedMinScore,
      skill: debouncedSkill,
      search: debouncedSearch,
      sortBy,
      sortOrder,
    }),
    [debouncedMinScore, debouncedSkill, debouncedSearch, sortBy, sortOrder]
  );

  const matchesQuery = useQuery<MatchListResponse, ApiError>({
    queryKey: matchingQueryKeys.jobMatches(
      organizationId,
      activeJobId,
      matchFilters
    ),
    queryFn: ({ signal }) =>
      getJobMatches(activeJobId, {
        ...matchFilters,
        organizationId,
        accessToken,
        signal,
      }),
    enabled: canQuery && Boolean(activeJobId),
    placeholderData: (previousData) => previousData,
    staleTime: 10_000,
  });

  const jobForDisplay = matchesQuery.data?.job ?? selectedJob;

  const weightPercentages = useMemo<ScoringWeightPercentages>(() => {
    if (weightOverrides && weightOverrides.jobId === activeJobId) {
      return weightOverrides.weights;
    }
    const weightsSource =
      matchesQuery.data?.job?.scoring_weights ??
      selectedJob?.scoring_weights ??
      matchesQuery.data?.default_weights;
    return weightsSource
      ? toWeightPercentages(weightsSource)
      : getDefaultWeightPercentages();
  }, [weightOverrides, activeJobId, matchesQuery.data, selectedJob]);

  const selectedCompareIds = useMemo(
    () => (compareSelection.jobId === activeJobId ? compareSelection.ids : []),
    [compareSelection, activeJobId]
  );

  const inspectedMatch = useMemo(
    () => (inspectedState.jobId === activeJobId ? inspectedState.match : null),
    [inspectedState, activeJobId]
  );

  const detailQuery = useQuery<CandidateMatchItem, ApiError>({
    queryKey: matchingQueryKeys.detail(
      organizationId,
      inspectedMatch?.id ?? "none"
    ),
    queryFn: ({ signal }) =>
      getMatchDetail(inspectedMatch!.id, organizationId, {
        accessToken,
        signal,
      }),
    enabled: canQuery && Boolean(inspectedMatch?.id),
    staleTime: 15_000,
  });

  const matches = useMemo(
    () => matchesQuery.data?.matches ?? [],
    [matchesQuery.data]
  );
  const totalMatches = matchesQuery.data?.total ?? matches.length;
  const totalPersistedMatches = matchesQuery.data?.job?.match_count ?? totalMatches;
  const scoringVersion = matchesQuery.data?.scoring_version ?? "v1.0";

  const latestMatchedAt = useMemo(() => {
    let latestTime = 0;
    let latestIso: string | null = null;
    for (const item of matches) {
      if (!item.matched_at) continue;
      const ms = new Date(item.matched_at).getTime();
      if (Number.isFinite(ms) && ms >= latestTime) {
        latestTime = ms;
        latestIso = item.matched_at;
      }
    }
    return latestIso;
  }, [matches]);

  const modelVersion = useMemo(() => {
    return (
      matches.find((item) => Boolean(item.model_version))?.model_version ??
      "deterministic-rubric-v1.0"
    );
  }, [matches]);

  const suggestedSkills = useMemo(() => {
    if (!jobForDisplay) return [];
    const seen = new Set<string>();
    const combined: string[] = [];
    for (const skill of [
      ...jobForDisplay.required_skills,
      ...jobForDisplay.preferred_skills,
    ]) {
      const key = skill.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(skill);
    }
    return combined;
  }, [jobForDisplay]);

  const selectedComparisonCandidates = useMemo(
    () =>
      matches.filter((item) => selectedCompareIds.includes(item.candidate_id)),
    [matches, selectedCompareIds]
  );

  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    Boolean(skillInput.trim()) ||
    Boolean(minScoreInput.trim()) ||
    sortValue !== "overall_score:desc";

  function handleSelectJob(nextJobId: string) {
    setManualJobSelection({ fromUrl: urlJobId, jobId: nextJobId });
    setCompareOpen(false);
    router.replace(`/matching?jobId=${encodeURIComponent(nextJobId)}`);
  }

  function resetFilters() {
    setSearchInput("");
    setDebouncedSearch("");
    setSkillInput("");
    setDebouncedSkill("");
    setMinScoreInput("");
    setDebouncedMinScore(null);
    setSortValue("overall_score:desc");
  }

  function handleToggleCompare(candidateId: string) {
    const result = toggleComparisonSelection(selectedCompareIds, candidateId);
    if (result.limitReached) {
      toast.info(
        `You can compare up to ${MAX_COMPARISON_CANDIDATES} candidates at once.`
      );
      return;
    }
    setCompareSelection({ jobId: activeJobId, ids: result.nextIds });
  }

  function handleWeightsChange(next: ScoringWeightPercentages) {
    setWeightOverrides({ jobId: activeJobId, weights: next });
  }

  function handleNormalizeWeights() {
    const normalized = toNormalizedScoringWeights(weightPercentages);
    setWeightOverrides({
      jobId: activeJobId,
      weights: toWeightPercentages(normalized),
    });
  }

  function handleResetWeights() {
    setWeightOverrides({
      jobId: activeJobId,
      weights: toWeightPercentages(DEFAULT_SCORING_WEIGHTS),
    });
  }

  async function handleRunMatching() {
    if (!activeJobId || !canRunMatching) return;
    setIsRunningMatch(true);
    try {
      const normalizedWeights = toNormalizedScoringWeights(weightPercentages);
      setWeightOverrides({
        jobId: activeJobId,
        weights: toWeightPercentages(normalizedWeights),
      });

      const response = await runJobMatching(
        activeJobId,
        {
          weights: normalizedWeights,
          refresh: true,
        },
        organizationId,
        { accessToken }
      );

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: matchingQueryKeys.jobLists(),
        }),
        queryClient.invalidateQueries({
          queryKey: jobsQueryKeys.lists(),
        }),
        queryClient.invalidateQueries({
          queryKey: jobsQueryKeys.detail(organizationId, activeJobId),
        }),
        queryClient.invalidateQueries({
          queryKey: ["dashboard", "overview"],
        }),
      ]);

      toast.success(
        `Evaluated ${response.matched_count} candidate${
          response.matched_count === 1 ? "" : "s"
        } (${response.scoring_version})`
      );
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Failed to run candidate matching."
      );
    } finally {
      setIsRunningMatch(false);
    }
  }

  async function handleExport(format: MatchExportFormat) {
    if (!activeJobId || !canReadMatches) return;
    setExportingFormat(format);
    try {
      const result = await exportJobMatches(activeJobId, format, matchFilters, {
        organizationId,
        accessToken,
      });
      toast.success(`Exported ${result.filename}`);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : `Failed to export matches as ${format.toUpperCase()}.`
      );
    } finally {
      setExportingFormat(null);
    }
  }

  return (
    <AppShell>
      {workspace.authLoading || workspace.profileLoading ? (
        <LoadingSkeleton variant="page" />
      ) : !workspace.configured ? (
        <EmptyState
          icon={Lock}
          badge="Configuration required"
          title="Configure Supabase to run candidate matching"
          description="Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in frontend/.env.local to authenticate and evaluate candidates."
        />
      ) : !workspace.user ? (
        <EmptyState
          icon={ShieldCheck}
          badge="Authentication required"
          title="Sign in to open Candidate Matching"
          description="Sign in with your organization account to score candidates against job rubrics, inspect evidence citations, and compare shortlisted talent."
          action={
            <Button asChild variant="accent">
              <Link href="/login">Sign in</Link>
            </Button>
          }
        />
      ) : workspace.isSuspended ? (
        <ErrorState
          title="Organization membership suspended"
          message="Your access to this workspace is currently suspended. Contact an organization owner or administrator."
        />
      ) : workspace.needsOnboarding || !profile ? (
        <EmptyState
          icon={ShieldCheck}
          badge="Onboarding required"
          title="Create your organization workspace first"
          description="Complete onboarding to unlock tenant-isolated job requisitions and explainable candidate matching."
          action={
            <Button asChild variant="accent">
              <Link href="/onboarding">Complete onboarding</Link>
            </Button>
          }
        />
      ) : workspace.profileError ? (
        <ErrorState
          title="Unable to verify workspace profile"
          message={workspace.profileError.message}
          code={workspace.profileError.code}
          requestId={workspace.profileError.requestId}
        />
      ) : !canReadMatches || !canReadJobs ? (
        <ErrorState
          title="Access restricted"
          message="Your current workspace role does not have permission to view candidate matches."
        />
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className="space-y-6"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                  Candidate matching
                </h1>
                <Badge variant="accent" className="tabular-nums">
                  {scoringVersion}
                </Badge>
                {jobForDisplay ? (
                  <JobStatusBadge status={jobForDisplay.status} />
                ) : null}
              </div>
              <p className="text-sm text-muted-foreground">
                Deterministic, evidence-backed rubric scoring across required
                skills, experience, projects, education, and semantic fit.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setWeightsOpen((prev) => !prev)}
              >
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                {weightsOpen ? "Hide weights" : "Scoring weights"}
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={
                  !activeJobId ||
                  matches.length === 0 ||
                  exportingFormat !== null
                }
                onClick={() => void handleExport("csv")}
              >
                <Download className="size-3.5" aria-hidden="true" />
                {exportingFormat === "csv" ? "Exporting..." : "Export CSV"}
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={
                  !activeJobId ||
                  matches.length === 0 ||
                  exportingFormat !== null
                }
                onClick={() => void handleExport("json")}
              >
                <FileJson className="size-3.5" aria-hidden="true" />
                {exportingFormat === "json" ? "Exporting..." : "Export JSON"}
              </Button>

              {canRunMatching ? (
                <Button
                  type="button"
                  variant="accent"
                  disabled={!activeJobId || isRunningMatch}
                  onClick={() => void handleRunMatching()}
                >
                  {isRunningMatch ? (
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : totalMatches > 0 ? (
                    <RefreshCw className="size-4" aria-hidden="true" />
                  ) : (
                    <Play className="size-4" aria-hidden="true" />
                  )}
                  {isRunningMatch
                    ? "Running matching..."
                    : totalPersistedMatches > 0
                      ? "Refresh matches"
                      : "Start matching"}
                </Button>
              ) : null}
            </div>
          </div>

          <Card className="border-border bg-card">
            <CardContent className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                <label
                  htmlFor="matching-job-selector"
                  className="text-xs font-semibold text-foreground"
                >
                  Target job requisition
                </label>
                <div className="w-full sm:w-80">
                  <Select
                    value={activeJobId}
                    onValueChange={handleSelectJob}
                    disabled={
                      jobsQuery.isLoading || (jobs.length === 0 && !activeJobId)
                    }
                  >
                    <SelectTrigger
                      id="matching-job-selector"
                      aria-label="Select target job requisition"
                    >
                      <SelectValue
                        placeholder={
                          jobsQuery.isLoading
                            ? "Loading jobs..."
                            : "Select a job requisition"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {activeJobId &&
                      !jobs.some((job) => job.id === activeJobId) &&
                      matchesQuery.data?.job ? (
                        <SelectItem value={matchesQuery.data.job.id}>
                          {matchesQuery.data.job.title}
                          {matchesQuery.data.job.department
                            ? ` · ${matchesQuery.data.job.department}`
                            : ""}
                        </SelectItem>
                      ) : null}
                      {jobs.map((job) => (
                        <SelectItem key={job.id} value={job.id}>
                          {job.title}
                          {job.department ? ` · ${job.department}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Users className="size-3.5 text-hp-accent-text" aria-hidden="true" />
                  <strong className="text-foreground">
                    {totalPersistedMatches}
                  </strong>{" "}
                  persisted match{totalPersistedMatches === 1 ? "" : "es"}
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Clock className="size-3.5" aria-hidden="true" />
                  Matched at:{" "}
                  <strong className="text-foreground">
                    {formatMatchedAt(latestMatchedAt)}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-xs">
                  <Scale className="size-3.5" aria-hidden="true" />
                  {scoringVersion} · {modelVersion}
                </span>
              </div>
            </CardContent>
          </Card>

          {weightsOpen ? (
            <ScoringWeightsEditor
              weights={weightPercentages}
              onChange={handleWeightsChange}
              onNormalize={handleNormalizeWeights}
              onReset={handleResetWeights}
              onApplyAndRun={() => void handleRunMatching()}
              canRun={canRunMatching}
              isRunning={isRunningMatch}
              hasJob={Boolean(activeJobId)}
            />
          ) : null}

          {isRunningMatch ? (
            <Card className="border-hp-accent/30 bg-hp-accent-soft">
              <CardContent className="flex items-center gap-3 p-4 text-sm text-foreground">
                <Loader2
                  className="size-4 shrink-0 animate-spin text-hp-accent-text"
                  aria-hidden="true"
                />
                <span>
                  Evaluating organization candidates against{" "}
                  <strong>{jobForDisplay?.title || "selected job"}</strong>{" "}
                  rubric weights...
                </span>
              </CardContent>
            </Card>
          ) : null}

          {jobsQuery.isError ? (
            <ErrorState
              title="Unable to load job requisitions"
              message={jobsQuery.error.message}
              code={jobsQuery.error.code}
              requestId={jobsQuery.error.requestId}
              onRetry={() => void jobsQuery.refetch()}
              isRetrying={jobsQuery.isFetching}
            />
          ) : !jobsQuery.isLoading && jobs.length === 0 ? (
            <EmptyState
              icon={Briefcase}
              badge="No jobs yet"
              title="Create a job requisition before running matching"
              description="Define mandatory skills, preferred skills, experience requirements, and scoring rubric weights on the Jobs page."
              action={
                <Button asChild variant="accent">
                  <Link href="/jobs">Go to Jobs &amp; Rubrics</Link>
                </Button>
              }
            />
          ) : !activeJobId ? (
            <EmptyState
              icon={Briefcase}
              title="Select a job requisition"
              description="Choose a job from the selector above to inspect or run candidate matching."
            />
          ) : matchesQuery.isLoading ? (
            <LoadingSkeleton variant="card" />
          ) : matchesQuery.isError ? (
            <ErrorState
              title="Unable to load match results"
              message={matchesQuery.error.message}
              code={matchesQuery.error.code}
              requestId={matchesQuery.error.requestId}
              onRetry={() => void matchesQuery.refetch()}
              isRetrying={matchesQuery.isFetching}
            />
          ) : (
            <>
              <MatchingFiltersBar
                searchInput={searchInput}
                onSearchChange={setSearchInput}
                minScoreInput={minScoreInput}
                onMinScoreChange={setMinScoreInput}
                skillInput={skillInput}
                onSkillChange={setSkillInput}
                sortValue={sortValue}
                onSortChange={setSortValue}
                suggestedSkills={suggestedSkills}
                hasActiveFilters={hasActiveFilters}
                onResetFilters={resetFilters}
                filteredCount={matches.length}
                totalCount={totalMatches}
              />

              {matches.length === 0 ? (
                <EmptyState
                  icon={Users}
                  badge={hasActiveFilters ? "Filtered view" : "Ready to evaluate"}
                  title={
                    hasActiveFilters
                      ? "No candidates match your current filters"
                      : `No matches recorded for "${
                          jobForDisplay?.title || "this job"
                        }" yet`
                  }
                  description={
                    hasActiveFilters
                      ? "Adjust the minimum score, skill, or search query to view ranked candidates."
                      : "Run deterministic rubric matching to score organization candidates against this job's requirements and weights."
                  }
                  action={
                    hasActiveFilters ? (
                      <Button variant="outline" onClick={resetFilters}>
                        Clear filters
                      </Button>
                    ) : canRunMatching ? (
                      <Button
                        variant="accent"
                        onClick={() => void handleRunMatching()}
                        disabled={isRunningMatch}
                      >
                        <Play className="size-4" aria-hidden="true" />
                        Start matching
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <RankedMatchesList
                  matches={matches}
                  selectedCandidateIds={selectedCompareIds}
                  onToggleCompare={handleToggleCompare}
                  onClearCompare={() =>
                    setCompareSelection({ jobId: activeJobId, ids: [] })
                  }
                  onOpenCompare={() => setCompareOpen(true)}
                  onInspectMatch={(match) =>
                    setInspectedState({ jobId: activeJobId, match })
                  }
                />
              )}
            </>
          )}

          <CandidateComparisonDialog
            open={compareOpen}
            onOpenChange={setCompareOpen}
            candidates={selectedComparisonCandidates}
            jobTitle={jobForDisplay?.title}
          />

          <MatchDetailDrawer
            match={detailQuery.data ?? inspectedMatch}
            open={Boolean(inspectedMatch)}
            onOpenChange={(open) => {
              if (!open) setInspectedState({ jobId: activeJobId, match: null });
            }}
            isLoadingDetail={detailQuery.isFetching}
          />
        </motion.div>
      )}
    </AppShell>
  );
}

export default function MatchingPage() {
  return (
    <Suspense fallback={<LoadingSkeleton variant="page" />}>
      <MatchingWorkspaceContent />
    </Suspense>
  );
}
