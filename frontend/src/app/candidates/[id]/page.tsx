"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Columns2,
  FileText,
  Lock,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";

import { CandidateProfileHeader } from "@/components/candidates/candidate-profile-header";
import { CandidateResumePreview } from "@/components/candidates/candidate-resume-preview";
import { CandidateStructuredProfile } from "@/components/candidates/candidate-structured-profile";

const CandidateEditDrawer = dynamic(
  () =>
    import("@/components/candidates/candidate-edit-drawer").then(
      (mod) => mod.CandidateEditDrawer
    ),
  { ssr: false }
);
import { AppShell } from "@/components/layout/app-shell";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  hasWorkspacePermission,
  useWorkspace,
} from "@/hooks/use-workspace";
import { ApiError } from "@/lib/api";
import {
  candidatesQueryKeys,
  deleteCandidate,
  getCandidate,
} from "@/lib/candidates-api";
import type { CandidateDetailResponse } from "@/lib/phase3-types";

export default function CandidateProfilePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const workspace = useWorkspace();

  const candidateId = typeof params?.id === "string" ? params.id : "";
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [workspaceLayout, setWorkspaceLayout] = useState<
    "split" | "profile" | "preview"
  >("split");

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
    canRead &&
    Boolean(candidateId);

  const candidateQuery = useQuery<CandidateDetailResponse, ApiError>({
    queryKey: candidatesQueryKeys.detail(organizationId, candidateId),
    queryFn: ({ signal }) =>
      getCandidate(candidateId, organizationId, { accessToken, signal }),
    enabled: canQuery,
    staleTime: 15_000,
  });

  async function handleConfirmDelete() {
    if (!candidateQuery.data || !canDelete) return;
    setIsDeleting(true);
    try {
      await deleteCandidate(candidateQuery.data.id, organizationId, {
        deleteResumes: true,
        accessToken,
      });
      await queryClient.invalidateQueries({
        queryKey: candidatesQueryKeys.lists(),
      });
      await queryClient.invalidateQueries({
        queryKey: ["dashboard", "overview"],
      });
      toast.success(`Deleted candidate ${candidateQuery.data.full_name}`);
      setDeleteOpen(false);
      router.push("/candidates");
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

  const candidate = candidateQuery.data;

  return (
    <AppShell>
      {workspace.authLoading || workspace.profileLoading ? (
        <LoadingSkeleton variant="page" />
      ) : !workspace.configured ? (
        <EmptyState
          headingAs="h1"
          icon={Lock}
          badge="Configuration Required"
          title="Configure Supabase to view candidate profiles"
          description="Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to frontend/.env.local to authenticate and view tenant candidate records."
        />
      ) : !workspace.user ? (
        <EmptyState
          headingAs="h1"
          icon={ShieldCheck}
          badge="Authentication Required"
          title="Sign in to view candidate profile"
          description="Sign in with your organization account to inspect structured candidate profiles and private resume documents."
          action={
            <Button asChild variant="accent">
              <Link href="/login">Sign in</Link>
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
          badge="Onboarding Required"
          title="Complete workspace onboarding"
          description="Create or join an organization workspace before viewing candidate details."
          action={
            <Button asChild variant="accent">
              <Link href="/onboarding">Complete onboarding</Link>
            </Button>
          }
        />
      ) : !canRead ? (
        <ErrorState
          title="Access restricted"
          message="Your current role does not have permission to view candidate profiles."
        />
      ) : candidateQuery.isLoading ? (
        <LoadingSkeleton variant="page" />
      ) : candidateQuery.isError ? (
        <div className="space-y-4">
          <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
            <Link href="/candidates">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to Candidates
            </Link>
          </Button>
          <ErrorState
            title="Unable to load candidate profile"
            message={candidateQuery.error.message}
            code={candidateQuery.error.code}
            requestId={candidateQuery.error.requestId}
            onRetry={() => {
              void candidateQuery.refetch();
            }}
            isRetrying={candidateQuery.isFetching}
          />
        </div>
      ) : !candidate ? (
        <EmptyState
          icon={UserCheck}
          title="Candidate not found"
          description="This candidate profile may have been deleted or belongs to a different organization."
          action={
            <Button asChild variant="outline">
              <Link href="/candidates">Back to Candidates</Link>
            </Button>
          }
        />
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          className="space-y-5"
        >
          <CandidateProfileHeader
            candidate={candidate}
            organizationId={organizationId}
            accessToken={accessToken}
            canWrite={canWrite}
            canDelete={canDelete}
            onEdit={() => setEditOpen(true)}
            onDelete={() => setDeleteOpen(true)}
          />

          {/* Desktop workspace mode selector (xl+ only to keep 1024px tablets spacious) */}
          <div className="hidden items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-2.5 xl:flex">
            <p className="text-xs text-muted-foreground">
              Workspace layout — inspect extracted structure alongside the private source resume.
            </p>
            <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-background p-1">
              <Button
                type="button"
                size="sm"
                variant={workspaceLayout === "split" ? "default" : "ghost"}
                onClick={() => setWorkspaceLayout("split")}
                className="h-8 px-2.5 text-xs"
              >
                <Columns2 className="size-3.5" aria-hidden="true" />
                Split View
              </Button>
              <Button
                type="button"
                size="sm"
                variant={workspaceLayout === "profile" ? "default" : "ghost"}
                onClick={() => setWorkspaceLayout("profile")}
                className="h-8 px-2.5 text-xs"
              >
                <UserCheck className="size-3.5" aria-hidden="true" />
                Structured Profile
              </Button>
              <Button
                type="button"
                size="sm"
                variant={workspaceLayout === "preview" ? "default" : "ghost"}
                onClick={() => setWorkspaceLayout("preview")}
                className="h-8 px-2.5 text-xs"
              >
                <FileText className="size-3.5" aria-hidden="true" />
                Resume Preview
              </Button>
            </div>
          </div>

          {/* Mobile/tablet tabbed workspace */}
          <div className="xl:hidden">
            <Tabs defaultValue="profile" className="space-y-4">
              <TabsList className="w-full">
                <TabsTrigger value="profile">
                  <UserCheck className="size-3.5" aria-hidden="true" />
                  Structured Profile
                </TabsTrigger>
                <TabsTrigger value="resume">
                  <FileText className="size-3.5" aria-hidden="true" />
                  Resume Preview ({candidate.resumes.length})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="profile">
                <CandidateStructuredProfile candidate={candidate} />
              </TabsContent>

              <TabsContent value="resume">
                <CandidateResumePreview
                  candidateId={candidate.id}
                  resumes={candidate.resumes}
                  organizationId={organizationId}
                  accessToken={accessToken}
                  canWrite={canWrite}
                />
              </TabsContent>
            </Tabs>
          </div>

          {/* Desktop two-column / focused workspace */}
          <div className="hidden xl:block">
            {workspaceLayout === "split" ? (
              <div className="grid items-start gap-6 xl:grid-cols-12">
                <div className="xl:col-span-7">
                  <CandidateStructuredProfile candidate={candidate} />
                </div>
                <div className="xl:sticky xl:top-6 xl:col-span-5">
                  <CandidateResumePreview
                    candidateId={candidate.id}
                    resumes={candidate.resumes}
                    organizationId={organizationId}
                    accessToken={accessToken}
                    canWrite={canWrite}
                  />
                </div>
              </div>
            ) : workspaceLayout === "profile" ? (
              <CandidateStructuredProfile candidate={candidate} />
            ) : (
              <CandidateResumePreview
                candidateId={candidate.id}
                resumes={candidate.resumes}
                organizationId={organizationId}
                accessToken={accessToken}
                canWrite={canWrite}
              />
            )}
          </div>

          {canWrite ? (
            <CandidateEditDrawer
              open={editOpen}
              onOpenChange={setEditOpen}
              candidate={candidate}
              organizationId={organizationId}
              accessToken={accessToken}
            />
          ) : null}

          <ConfirmDialog
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            title="Delete candidate profile?"
            description={`Permanently delete ${candidate.full_name} and remove ${candidate.resumes.length} linked resume file(s) from private storage? This action cannot be undone.`}
            confirmLabel="Delete candidate"
            destructive
            isConfirming={isDeleting}
            onConfirm={handleConfirmDelete}
          />
        </motion.div>
      )}
    </AppShell>
  );
}
