"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FileUp,
  Lock,
  RefreshCw,
  ShieldCheck,
  Upload,
  Users,
} from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";

import { CandidateDirectoryFilters } from "@/components/candidates/candidate-directory-filters";
import { CandidateDirectoryTable } from "@/components/candidates/candidate-directory-table";
import { AppShell } from "@/components/layout/app-shell";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  hasWorkspacePermission,
  useWorkspace,
} from "@/hooks/use-workspace";
import { ApiError } from "@/lib/api";
import {
  candidatesQueryKeys,
  deleteCandidate,
  listCandidates,
} from "@/lib/candidates-api";
import type {
  CandidateListItem,
  CandidateListResponse,
} from "@/lib/phase3-types";

export default function CandidatesPage() {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [skillInput, setSkillInput] = useState("");
  const [debouncedSkill, setDebouncedSkill] = useState("");
  const [pipelineStage, setPipelineStage] = useState<string>("all");
  const [parseStatus, setParseStatus] = useState<string>("all");
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const [candidateToDelete, setCandidateToDelete] =
    useState<CandidateListItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSkill(skillInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [skillInput]);

  const profile = workspace.profile;
  const organizationId = profile?.organization_id;
  const accessToken = workspace.session?.access_token;

  const canRead = hasWorkspacePermission(profile, "candidates", "read");
  const canWrite = hasWorkspacePermission(profile, "candidates", "write");
  const canDelete = hasWorkspacePermission(profile, "candidates", "delete");

  const canQuery =
    workspace.configured &&
    Boolean(accessToken) &&
    Boolean(profile) &&
    !workspace.needsOnboarding &&
    !workspace.isSuspended &&
    canRead;

  const filterParams = {
    search: debouncedSearch,
    pipelineStage,
    parseStatus,
    skill: debouncedSkill,
    page,
    pageSize,
  };

  const candidatesQuery = useQuery<CandidateListResponse, ApiError>({
    queryKey: candidatesQueryKeys.list(organizationId, filterParams),
    queryFn: ({ signal }) =>
      listCandidates({
        ...filterParams,
        organizationId,
        accessToken,
        signal,
      }),
    enabled: canQuery,
    placeholderData: (previousData) => previousData,
    staleTime: 15_000,
  });

  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    Boolean(skillInput.trim()) ||
    pipelineStage !== "all" ||
    parseStatus !== "all";

  function resetFilters() {
    setSearchInput("");
    setDebouncedSearch("");
    setSkillInput("");
    setDebouncedSkill("");
    setPipelineStage("all");
    setParseStatus("all");
    setPage(1);
  }

  async function handleConfirmDelete() {
    if (!candidateToDelete || !canDelete) return;
    setIsDeleting(true);
    try {
      const result = await deleteCandidate(
        candidateToDelete.id,
        organizationId,
        {
          deleteResumes: true,
          accessToken,
        }
      );
      await queryClient.invalidateQueries({
        queryKey: candidatesQueryKeys.lists(),
      });
      await queryClient.invalidateQueries({
        queryKey: ["dashboard", "overview"],
      });
      toast.success(
        `Deleted ${candidateToDelete.full_name}${
          result.deleted_resumes_count > 0
            ? ` and ${result.deleted_resumes_count} linked resume(s)`
            : ""
        }`
      );
      setCandidateToDelete(null);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Failed to delete candidate."
      );
    } finally {
      setIsDeleting(false);
    }
  }

  const items = candidatesQuery.data?.items ?? [];
  const total = candidatesQuery.data?.total ?? 0;
  const totalPages = candidatesQuery.data?.total_pages ?? 0;

  return (
    <AppShell>
      {workspace.authLoading || workspace.profileLoading ? (
        <LoadingSkeleton variant="page" />
      ) : !workspace.configured ? (
        <EmptyState
          headingAs="h1"
          icon={Lock}
          badge="Configuration Required"
          title="Configure Supabase to browse candidates"
          description="Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in frontend/.env.local to authenticate and view organization candidates."
        />
      ) : !workspace.user ? (
        <EmptyState
          headingAs="h1"
          icon={ShieldCheck}
          badge="Authentication Required"
          title="Sign in to view Candidate Directory"
          description="Sign in with your organization account to search structured candidate profiles, filter by skills or pipeline stage, and inspect source resumes."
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
          headingAs="h1"
          icon={ShieldCheck}
          badge="Onboarding Required"
          title="Create your organization workspace first"
          description="Complete onboarding to unlock tenant-isolated candidate profiles and resume parsing."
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
      ) : !canRead ? (
        <ErrorState
          title="Access restricted"
          message="Your current role does not include candidate directory read permissions."
        />
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          className="space-y-5"
        >
          <div className="flex flex-col gap-4 rounded-xl border border-border bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-semibold tracking-tight text-foreground">
                  Candidate Directory
                </h1>
                <Badge variant="accent">
                  <Users className="size-3" aria-hidden="true" />
                  {total} candidate{total === 1 ? "" : "s"}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Search parsed candidate profiles, track pipeline stages, and inspect field-level confidence &amp; source resumes.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void candidatesQuery.refetch()}
                disabled={candidatesQuery.isFetching}
              >
                <RefreshCw
                  className={`size-3.5 ${
                    candidatesQuery.isFetching ? "animate-spin" : ""
                  }`}
                  aria-hidden="true"
                />
                Refresh
              </Button>
              {canWrite ? (
                <Button asChild variant="accent" size="sm">
                  <Link href="/resumes">
                    <Upload className="size-3.5" aria-hidden="true" />
                    Upload Resumes
                  </Link>
                </Button>
              ) : (
                <Button asChild variant="outline" size="sm">
                  <Link href="/resumes">
                    <FileUp className="size-3.5" aria-hidden="true" />
                    Resume Library
                  </Link>
                </Button>
              )}
            </div>
          </div>

          {!canWrite ? (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-foreground"
            >
              <Lock
                className="size-4 shrink-0 text-amber-600"
                aria-hidden="true"
              />
              <span>
                You have read-only access to the candidate directory. Editing or deleting candidate records requires Recruiter, Hiring Manager, Admin, or Owner permissions.
              </span>
            </div>
          ) : null}

          <CandidateDirectoryFilters
            search={searchInput}
            pipelineStage={pipelineStage}
            parseStatus={parseStatus}
            skill={skillInput}
            onSearchChange={setSearchInput}
            onPipelineStageChange={(val) => {
              setPipelineStage(val);
              setPage(1);
            }}
            onParseStatusChange={(val) => {
              setParseStatus(val);
              setPage(1);
            }}
            onSkillChange={setSkillInput}
            onReset={resetFilters}
            hasActiveFilters={hasActiveFilters}
          />

          {candidatesQuery.isLoading ? (
            <LoadingSkeleton variant="card" />
          ) : candidatesQuery.isError ? (
            <ErrorState
              title="Failed to load candidates"
              message={candidatesQuery.error.message}
              code={candidatesQuery.error.code}
              requestId={candidatesQuery.error.requestId}
              onRetry={() => {
                void candidatesQuery.refetch();
              }}
              isRetrying={candidatesQuery.isFetching}
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={Users}
              badge={hasActiveFilters ? "No Matching Candidates" : "Empty Directory"}
              title={
                hasActiveFilters
                  ? "No candidates match your current filters"
                  : "No candidates in your workspace yet"
              }
              description={
                hasActiveFilters
                  ? "Try clearing your search query, skill filter, or stage/status filters to see all organization candidates."
                  : "Upload PDF or DOCX resumes in the Resume Library to automatically extract structured candidate profiles with Gemini AI."
              }
              action={
                <div className="flex flex-wrap gap-2.5">
                  {hasActiveFilters ? (
                    <Button type="button" variant="outline" onClick={resetFilters}>
                      Clear all filters
                    </Button>
                  ) : null}
                  <Button asChild variant="accent">
                    <Link href="/resumes">
                      <Upload className="size-4" aria-hidden="true" />
                      Go to Resume Library
                    </Link>
                  </Button>
                </div>
              }
            />
          ) : (
            <CandidateDirectoryTable
              items={items}
              total={total}
              page={page}
              pageSize={pageSize}
              totalPages={totalPages}
              canDelete={canDelete}
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
              onRequestDelete={setCandidateToDelete}
              onSelectSkill={(selectedSkill) => {
                setSkillInput(selectedSkill);
                setDebouncedSkill(selectedSkill);
                setPage(1);
              }}
            />
          )}
        </motion.div>
      )}

      <ConfirmDialog
        open={Boolean(candidateToDelete)}
        onOpenChange={(open) => {
          if (!open) setCandidateToDelete(null);
        }}
        title="Delete candidate profile?"
        description={
          candidateToDelete
            ? `Permanently delete ${candidateToDelete.full_name} and clean up linked resume files in your organization's private storage? This action cannot be undone.`
            : ""
        }
        confirmLabel="Delete candidate"
        destructive
        isConfirming={isDeleting}
        onConfirm={handleConfirmDelete}
      />
    </AppShell>
  );
}
