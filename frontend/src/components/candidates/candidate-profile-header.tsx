"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Briefcase,
  Download,
  ExternalLink,
  FolderGit2,
  Globe,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import {
  ParseStatusBadge,
  PipelineStageBadge,
  PromptInjectionBadge,
  getCandidateInitials,
} from "@/components/candidates/candidate-badges";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ApiError } from "@/lib/api";
import { getResumeSignedUrl } from "@/lib/candidates-api";
import type { CandidateDetailResponse } from "@/lib/phase3-types";

function isSafeHttpUrl(url?: string | null): url is string {
  if (!url) return false;
  const trimmed = url.trim().toLowerCase();
  return trimmed.startsWith("http://") || trimmed.startsWith("https://");
}

export interface CandidateProfileHeaderProps {
  candidate: CandidateDetailResponse;
  organizationId?: string;
  accessToken?: string;
  canWrite: boolean;
  canDelete: boolean;
  onEdit: () => void;
  onDelete: () => void;
}

export function CandidateProfileHeader({
  candidate,
  organizationId,
  accessToken,
  canWrite,
  canDelete,
  onEdit,
  onDelete,
}: CandidateProfileHeaderProps) {
  const [downloadingResume, setDownloadingResume] = useState(false);

  const primaryResume = candidate.resumes[0] ?? null;
  const allInjectionFlags = Array.from(
    new Set([
      ...(candidate.prompt_injection_flags ?? []),
      ...candidate.resumes.flatMap((resume) => resume.prompt_injection_flags ?? []),
    ])
  );

  async function handleDownloadPrimaryResume() {
    if (!primaryResume) return;
    setDownloadingResume(true);
    try {
      const signed = await getResumeSignedUrl(primaryResume.id, organizationId, {
        accessToken,
      });
      const anchor = document.createElement("a");
      anchor.href = signed.signed_url;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.download = signed.file_name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      toast.success(`Opening signed download for ${signed.file_name}`);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Unable to generate signed resume download URL."
      );
    } finally {
      setDownloadingResume(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
          <Link href="/candidates">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to Candidates
          </Link>
        </Button>
      </div>

      <Card className="border-border bg-white">
        <CardContent className="flex flex-col gap-5 pt-1 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-4">
            <Avatar className="size-14 shrink-0 border border-border">
              <AvatarFallback className="bg-hp-accent-soft text-base font-semibold text-hp-accent-text">
                {getCandidateInitials(candidate.full_name)}
              </AvatarFallback>
            </Avatar>

            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-semibold tracking-tight text-foreground">
                  {candidate.full_name}
                </h1>
                <PipelineStageBadge stage={candidate.pipeline_stage} />
                {primaryResume ? (
                  <ParseStatusBadge status={primaryResume.parse_status} />
                ) : null}
                {allInjectionFlags.length > 0 ? (
                  <PromptInjectionBadge flags={allInjectionFlags} />
                ) : null}
              </div>

              <p className="text-sm font-medium text-foreground">
                {candidate.current_title || "Role / Title not specified"}
              </p>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                {candidate.location ? (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    {candidate.location}
                  </span>
                ) : null}
                {candidate.email ? (
                  <a
                    href={`mailto:${candidate.email}`}
                    className="inline-flex items-center gap-1.5 text-foreground hover:text-hp-accent-text"
                  >
                    <Mail className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    {candidate.email}
                  </a>
                ) : null}
                {candidate.phone ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    {candidate.phone}
                  </span>
                ) : null}
              </div>

              {(isSafeHttpUrl(candidate.linkedin_url) ||
                isSafeHttpUrl(candidate.github_url) ||
                isSafeHttpUrl(candidate.portfolio_url)) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {isSafeHttpUrl(candidate.linkedin_url) ? (
                    <a
                      href={candidate.linkedin_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-hp-accent/40 hover:text-hp-accent-text"
                    >
                      <Briefcase className="size-3.5" aria-hidden="true" />
                      LinkedIn
                      <ExternalLink className="size-3 text-muted-foreground" aria-hidden="true" />
                    </a>
                  ) : null}
                  {isSafeHttpUrl(candidate.github_url) ? (
                    <a
                      href={candidate.github_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-hp-accent/40 hover:text-hp-accent-text"
                    >
                      <FolderGit2 className="size-3.5" aria-hidden="true" />
                      GitHub
                      <ExternalLink className="size-3 text-muted-foreground" aria-hidden="true" />
                    </a>
                  ) : null}
                  {isSafeHttpUrl(candidate.portfolio_url) ? (
                    <a
                      href={candidate.portfolio_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-hp-accent/40 hover:text-hp-accent-text"
                    >
                      <Globe className="size-3.5" aria-hidden="true" />
                      Portfolio
                      <ExternalLink className="size-3 text-muted-foreground" aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            {primaryResume ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={downloadingResume}
                onClick={() => void handleDownloadPrimaryResume()}
              >
                {downloadingResume ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="size-3.5" aria-hidden="true" />
                )}
                Download Resume
              </Button>
            ) : null}

            {canWrite ? (
              <Button
                type="button"
                variant="accent"
                size="sm"
                onClick={onEdit}
              >
                <Pencil className="size-3.5" aria-hidden="true" />
                Edit Candidate
              </Button>
            ) : null}

            {canDelete ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onDelete}
                className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                Delete
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
