"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  RefreshCw,
  ShieldAlert,
  UserCheck,
} from "lucide-react";

import { formatShortDateTime } from "@/components/dashboard/dashboard-utils";
import {
  ResumeSignalsRow,
  ResumeStatusBadge,
  formatConfidencePercent,
  formatExtractionMethod,
  getResumeFailureSummary,
} from "@/components/resumes/resume-status-badge";
import { ErrorState } from "@/components/shared/error-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiError } from "@/lib/api";
import type { ResumeSignedUrlResponse, ResumeSummary } from "@/lib/phase3-types";
import { formatFileSize, getResumeSignedUrl } from "@/lib/resumes-api";

export interface ResumePreviewDialogProps {
  resume: ResumeSummary | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationId?: string;
  accessToken?: string;
}

export function ResumePreviewDialog({
  resume,
  open,
  onOpenChange,
  organizationId,
  accessToken,
}: ResumePreviewDialogProps) {
  const signedUrlQuery = useQuery<ResumeSignedUrlResponse, ApiError>({
    queryKey: [
      "resume-signed-url",
      organizationId ?? "no-org",
      resume?.id ?? "none",
    ],
    queryFn: () =>
      getResumeSignedUrl(resume!.id, organizationId, 300, accessToken),
    enabled: open && Boolean(resume),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

  if (!resume) return null;

  const signedData = signedUrlQuery.data ?? null;
  const loading = signedUrlQuery.isLoading || signedUrlQuery.isFetching;
  const queryError = signedUrlQuery.error ?? null;

  const isPdf =
    resume.mime_type.toLowerCase() === "application/pdf" ||
    resume.file_name.toLowerCase().endsWith(".pdf");

  const failureInfo = getResumeFailureSummary({
    errorCode: resume.error_code,
    errorMessage: resume.error_message,
    ocrStatus: resume.ocr_status,
    isScanned: resume.is_scanned,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-4 sm:max-w-4xl">
        <DialogHeader className="pr-6">
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="truncate text-base sm:text-lg">
              {resume.file_name}
            </DialogTitle>
            <ResumeStatusBadge status={resume.parse_status} />
          </div>
          <DialogDescription>
            Private signed URL preview (expires in {signedData?.expires_in ?? 300}s) ·{" "}
            {formatFileSize(resume.file_size_bytes)} ·{" "}
            {formatExtractionMethod(resume.extraction_method, resume.ocr_status)}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2 rounded-lg border border-border bg-background p-3 text-xs sm:grid-cols-4">
          <div>
            <span className="text-muted-foreground">Candidate</span>
            <div className="mt-0.5 font-medium text-foreground">
              {resume.candidate_id ? (
                <Link
                  href={`/candidates/${resume.candidate_id}`}
                  className="inline-flex items-center gap-1 text-hp-accent-text hover:underline"
                >
                  <UserCheck className="size-3.5" aria-hidden="true" />
                  {resume.candidate_name || "View profile"}
                </Link>
              ) : (
                <span className="text-muted-foreground">Not linked</span>
              )}
            </div>
          </div>
          <div>
            <span className="text-muted-foreground">Confidence</span>
            <p className="mt-0.5 font-mono font-medium text-foreground">
              {formatConfidencePercent(resume.confidence_score)}
            </p>
          </div>
          <div>
            <span className="text-muted-foreground">Document Metrics</span>
            <p className="mt-0.5 font-medium text-foreground">
              {resume.page_count !== null && resume.page_count !== undefined
                ? `${resume.page_count} page${resume.page_count === 1 ? "" : "s"}`
                : "Pages —"}{" "}
              ·{" "}
              {resume.char_count !== null && resume.char_count !== undefined
                ? `${resume.char_count.toLocaleString()} chars`
                : "Chars —"}
            </p>
          </div>
          <div>
            <span className="text-muted-foreground">Uploaded</span>
            <p className="mt-0.5 font-medium text-foreground">
              {formatShortDateTime(resume.created_at)}
            </p>
          </div>
        </div>

        {resume.prompt_injection_flags.length > 0 ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
            <ShieldAlert
              className="mt-0.5 size-4 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">
                Untrusted prompt-injection markers detected &amp; sandboxed
              </p>
              <p className="mt-0.5 text-amber-800">
                Flagged patterns:{" "}
                <span className="font-mono">
                  {resume.prompt_injection_flags.join(", ")}
                </span>
              </p>
            </div>
          </div>
        ) : null}

        {failureInfo ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-xs text-red-900">
            <AlertTriangle
              className="mt-0.5 size-4 shrink-0 text-red-600"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">{failureInfo.title}</p>
              <p className="mt-0.5 text-red-800">{failureInfo.detail}</p>
            </div>
          </div>
        ) : null}

        <ResumeSignalsRow resume={resume} />

        <div className="min-h-[320px] flex-1 overflow-hidden rounded-lg border border-border bg-background">
          {loading ? (
            <div className="flex h-80 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-5 animate-spin text-hp-accent-text" />
              Generating secure short-lived preview link...
            </div>
          ) : queryError ? (
            <div className="p-4">
              <ErrorState
                title="Unable to generate signed preview URL"
                message={queryError.message}
                code={queryError.code}
                requestId={queryError.requestId}
                onRetry={() => void signedUrlQuery.refetch()}
              />
            </div>
          ) : signedData && isPdf ? (
            <iframe
              title={`Preview of ${resume.file_name}`}
              src={signedData.signed_url}
              className="h-[52vh] w-full bg-white"
            />
          ) : signedData ? (
            <div className="flex h-80 flex-col items-center justify-center gap-3 px-6 text-center">
              <div className="flex size-12 items-center justify-center rounded-xl border border-border bg-white text-hp-accent-text">
                <FileText className="size-6" aria-hidden="true" />
              </div>
              <div className="max-w-md space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  DOCX documents cannot be rendered inline by browsers
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Download the original DOCX file securely using the short-lived
                  signed URL below
                  {resume.candidate_id
                    ? ", or inspect the extracted structured profile on the candidate page."
                    : "."}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <Button asChild variant="accent" size="sm">
                  <a
                    href={signedData.signed_url}
                    download={resume.file_name}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Download className="size-4" />
                    Download DOCX
                  </a>
                </Button>
                {resume.candidate_id ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/candidates/${resume.candidate_id}`}>
                      View Candidate Profile
                    </Link>
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        <DialogFooter className="flex-wrap items-center justify-between gap-2 sm:justify-between">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              SHA-256: {resume.sha256_hash ? `${resume.sha256_hash.slice(0, 12)}…` : "—"}
            </Badge>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void signedUrlQuery.refetch()}
              disabled={loading}
            >
              <RefreshCw className="size-3.5" />
              Refresh link
            </Button>
          </div>

          <div className="flex items-center gap-2">
            {signedData ? (
              <>
                <Button asChild variant="outline" size="sm">
                  <a
                    href={signedData.signed_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink className="size-3.5" />
                    Open tab
                  </a>
                </Button>
                <Button asChild variant="accent" size="sm">
                  <a
                    href={signedData.signed_url}
                    download={resume.file_name}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Download className="size-3.5" />
                    Download
                  </a>
                </Button>
              </>
            ) : null}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
