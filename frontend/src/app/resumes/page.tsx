"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  FileCheck2,
  FileText,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";

import { AppShell } from "@/components/layout/app-shell";
import { ResumeLibraryTable } from "@/components/resumes/resume-library-table";
import { ResumeUploader } from "@/components/resumes/resume-uploader";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { hasWorkspacePermission, useWorkspace } from "@/hooks/use-workspace";
import { ApiError } from "@/lib/api";
import type { ResumeListResponse, ResumeParseStatus } from "@/lib/phase3-types";
import { listResumes } from "@/lib/resumes-api";

export default function ResumesPage() {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ResumeParseStatus | "all">(
    "all"
  );
  const [page, setPage] = useState(1);

  const accessToken = workspace.session?.access_token;
  const organizationId = workspace.profile?.organization_id;

  const canQueryResumes =
    workspace.configured &&
    Boolean(accessToken) &&
    Boolean(workspace.profile) &&
    !workspace.needsOnboarding &&
    !workspace.isSuspended;

  const canWrite = hasWorkspacePermission(
    workspace.profile,
    "candidates",
    "write"
  );
  const canDelete = hasWorkspacePermission(
    workspace.profile,
    "candidates",
    "delete"
  );

  const resumesQuery = useQuery<ResumeListResponse, ApiError>({
    queryKey: [
      "resumes",
      organizationId ?? "no-org",
      statusFilter,
      search.trim(),
      page,
    ],
    queryFn: ({ signal }) =>
      listResumes({
        parseStatus: statusFilter,
        search,
        page,
        pageSize: 20,
        organizationId,
        accessToken,
        signal,
      }),
    enabled: canQueryResumes,
    staleTime: 15_000,
  });

  function handleSearchChange(nextSearch: string) {
    setSearch(nextSearch);
    setPage(1);
  }

  function handleStatusFilterChange(nextStatus: ResumeParseStatus | "all") {
    setStatusFilter(nextStatus);
    setPage(1);
  }

  function handleDataMutated() {
    void queryClient.invalidateQueries({ queryKey: ["resumes"] });
    void queryClient.invalidateQueries({ queryKey: ["candidates"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard", "overview"] });
  }

  const items = resumesQuery.data?.items ?? [];
  const parsedVisibleCount = items.filter(
    (item) => item.parse_status === "parsed"
  ).length;
  const failedVisibleCount = items.filter(
    (item) => item.parse_status === "failed"
  ).length;

  return (
    <AppShell>
      {workspace.authLoading || workspace.profileLoading ? (
        <LoadingSkeleton variant="page" />
      ) : !workspace.configured ? (
        <EmptyState
          headingAs="h1"
          icon={Lock}
          badge="Configuration Required"
          title="Connect Supabase to activate the Resume Library"
          description="Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in frontend/.env.local to authenticate and upload resumes to your organization's private storage bucket."
          action={
            <Button asChild variant="accent">
              <Link href="/settings">
                View setup &amp; health
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          }
        />
      ) : !workspace.user ? (
        <EmptyState
          headingAs="h1"
          icon={ShieldCheck}
          badge="Authentication Required"
          title="Sign in to upload and manage resumes"
          description="Sign in to ingest PDF and DOCX resumes with SHA-256 deduplication, prompt-injection defense, and structured Gemini AI extraction."
          action={
            <Button asChild variant="accent">
              <Link href="/login?next=/resumes">
                Sign in
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          }
        />
      ) : workspace.isSuspended ? (
        <ErrorState
          title="Organization access suspended"
          message="Your organization membership is currently suspended. Contact an organization owner or administrator to restore Resume Library access."
        />
      ) : workspace.needsOnboarding ? (
        <EmptyState
          headingAs="h1"
          icon={ShieldAlert}
          badge="Workspace Setup Required"
          title="Create or join an organization before uploading resumes"
          description="Resumes are isolated per organization in private storage and PostgreSQL RLS. Complete onboarding to provision your workspace."
          action={
            <Button asChild variant="accent">
              <Link href="/onboarding">
                Complete onboarding
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          }
        />
      ) : workspace.profileError ? (
        <ErrorState
          title="Unable to verify organization membership"
          message={workspace.profileError.message}
          code={workspace.profileError.code}
          requestId={workspace.profileError.requestId}
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-semibold text-foreground">
                  Resume Ingestion &amp; Document Vault
                </h1>
                <Badge variant="teal">Private Storage</Badge>
                {canWrite ? (
                  <Badge variant="accent">Upload Enabled</Badge>
                ) : (
                  <Badge variant="secondary">Read-only Role</Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Every uploaded PDF and DOCX undergoes extension, MIME, magic-byte,
                and prompt-injection checks before structured candidate extraction.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/candidates">
                  <Users className="size-3.5" />
                  Candidate Directory
                </Link>
              </Button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="border-border bg-white">
              <CardContent className="flex items-center justify-between pt-5 pb-5">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">
                    Total Resumes
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-foreground">
                    {resumesQuery.data?.total ?? 0}
                  </p>
                </div>
                <div className="flex size-10 items-center justify-center rounded-lg bg-hp-accent-soft text-hp-accent-text">
                  <FileText className="size-5" aria-hidden="true" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-border bg-white">
              <CardContent className="flex items-center justify-between pt-5 pb-5">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">
                    Parsed (Current View)
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-hp-teal-text">
                    {parsedVisibleCount}
                  </p>
                </div>
                <div className="flex size-10 items-center justify-center rounded-lg bg-hp-teal-soft text-hp-teal-text">
                  <FileCheck2 className="size-5" aria-hidden="true" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-border bg-white">
              <CardContent className="flex items-center justify-between pt-5 pb-5">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">
                    Needs Attention (Current View)
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-foreground">
                    {failedVisibleCount}
                  </p>
                </div>
                <div className="flex size-10 items-center justify-center rounded-lg bg-slate-100 text-foreground">
                  <ShieldAlert className="size-5" aria-hidden="true" />
                </div>
              </CardContent>
            </Card>
          </div>

          <ResumeUploader
            organizationId={organizationId}
            accessToken={accessToken}
            canWrite={canWrite}
            onUploadComplete={handleDataMutated}
          />

          <ResumeLibraryTable
            data={resumesQuery.data}
            isLoading={resumesQuery.isLoading}
            isFetching={resumesQuery.isFetching}
            error={resumesQuery.error ?? null}
            search={search}
            onSearchChange={handleSearchChange}
            statusFilter={statusFilter}
            onStatusFilterChange={handleStatusFilterChange}
            page={page}
            onPageChange={setPage}
            onRefetch={() => void resumesQuery.refetch()}
            onMutated={handleDataMutated}
            organizationId={organizationId}
            accessToken={accessToken}
            canWrite={canWrite}
            canDelete={canDelete}
          />
        </div>
      )}
    </AppShell>
  );
}
