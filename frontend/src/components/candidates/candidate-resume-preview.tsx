"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";

import {
  ParseStatusBadge,
  PromptInjectionBadge,
} from "@/components/candidates/candidate-badges";
import { formatShortDateTime } from "@/components/dashboard/dashboard-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiError } from "@/lib/api";
import {
  candidatesQueryKeys,
  getResumeSignedUrl,
  retryCandidateResume,
} from "@/lib/candidates-api";
import type {
  CandidateLinkedResume,
  ResumeSignedUrlResponse,
} from "@/lib/phase3-types";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isPdfResume(resume: CandidateLinkedResume): boolean {
  return (
    resume.mime_type.toLowerCase().includes("pdf") ||
    resume.file_name.toLowerCase().endsWith(".pdf")
  );
}

export interface CandidateResumePreviewProps {
  candidateId: string;
  resumes: CandidateLinkedResume[];
  organizationId?: string;
  accessToken?: string;
  canWrite: boolean;
}

export function CandidateResumePreview({
  candidateId,
  resumes,
  organizationId,
  accessToken,
  canWrite,
}: CandidateResumePreviewProps) {
  const queryClient = useQueryClient();
  const [selectedResumeId, setSelectedResumeId] = useState<string>(
    resumes[0]?.id ?? ""
  );
  const [retrying, setRetrying] = useState(false);
  const [viewOverrides, setViewOverrides] = useState<
    Record<string, "document" | "text">
  >({});

  const selectedResume =
    resumes.find((r) => r.id === selectedResumeId) ?? resumes[0] ?? null;

  const isPdf = selectedResume ? isPdfResume(selectedResume) : false;
  const activeView: "document" | "text" = selectedResume
    ? viewOverrides[selectedResume.id] ?? (isPdf ? "document" : "text")
    : "document";

  const signedUrlQuery = useQuery<ResumeSignedUrlResponse, ApiError>({
    queryKey: [
      "candidates",
      "signed-url",
      organizationId ?? "no-org",
      selectedResume?.id ?? "none",
    ],
    queryFn: ({ signal }) =>
      getResumeSignedUrl(selectedResume!.id, organizationId, {
        accessToken,
        signal,
      }),
    enabled: Boolean(selectedResume),
    staleTime: 180_000,
    retry: 1,
  });

  const signedData = signedUrlQuery.data ?? null;
  const loadingUrl = signedUrlQuery.isFetching;
  const urlError = signedUrlQuery.isError
    ? signedUrlQuery.error.message
    : null;

  async function refreshSignedUrl() {
    if (!selectedResume) return;
    const result = await signedUrlQuery.refetch();
    if (result.isError) {
      toast.error(result.error.message);
    }
  }

  async function handleDownload() {
    if (!selectedResume) return;
    try {
      const expiresAtMs = signedData?.expires_at
        ? Date.parse(signedData.expires_at)
        : NaN;
      const isSignedUrlFresh =
        Boolean(signedData) &&
        (!Number.isFinite(expiresAtMs) || expiresAtMs - Date.now() > 15_000);
      const res = isSignedUrlFresh
        ? signedData!
        : await getResumeSignedUrl(selectedResume.id, organizationId, {
            accessToken,
          });
      const anchor = document.createElement("a");
      anchor.href = res.signed_url;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.download = res.file_name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Unable to download resume via signed URL."
      );
    }
  }

  async function handleRetryParsing() {
    if (!selectedResume || !canWrite) return;
    setRetrying(true);
    try {
      const result = await retryCandidateResume(
        selectedResume.id,
        organizationId,
        { accessToken }
      );
      await queryClient.invalidateQueries({
        queryKey: candidatesQueryKeys.detail(organizationId, candidateId),
      });
      await queryClient.invalidateQueries({
        queryKey: candidatesQueryKeys.lists(),
      });
      if (result.status === "parsed") {
        toast.success(`Re-parsed ${selectedResume.file_name} successfully`);
      } else {
        toast.error(
          result.error_message ||
            `Retry finished with status: ${result.status}`
        );
      }
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Failed to retry resume parsing."
      );
    } finally {
      setRetrying(false);
    }
  }

  if (!selectedResume) {
    return (
      <Card>
        <CardHeader className="border-b border-border">
          <CardTitle className="text-base">Source Resume Preview</CardTitle>
          <CardDescription>
            Private signed-URL viewer &amp; extracted document text
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border border-dashed border-border bg-background p-6 text-center text-sm text-muted-foreground">
            No source resume file is linked to this candidate record.
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-border">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="size-4 text-hp-accent-text" aria-hidden="true" />
              Source Resume Preview
            </CardTitle>
            <CardDescription className="truncate">
              {selectedResume.file_name} ·{" "}
              {formatFileSize(selectedResume.file_size_bytes)}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <ParseStatusBadge status={selectedResume.parse_status} />
            {selectedResume.prompt_injection_flags.length > 0 ? (
              <PromptInjectionBadge
                flags={selectedResume.prompt_injection_flags}
                compact
              />
            ) : null}
          </div>
        </div>

        {resumes.length > 1 ? (
          <div className="pt-2">
            <Select
              value={selectedResume.id}
              onValueChange={(val) => setSelectedResumeId(val)}
            >
              <SelectTrigger size="sm" aria-label="Select linked resume">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {resumes.map((resume) => (
                  <SelectItem key={resume.id} value={resume.id}>
                    {resume.file_name} ({resume.parse_status})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-background p-3 text-xs">
          <div>
            <p className="text-muted-foreground">Extraction Method</p>
            <p className="font-medium text-foreground">
              {selectedResume.extraction_method || "—"}
              {selectedResume.is_scanned ? " (Scanned)" : ""}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">OCR / Pages</p>
            <p className="font-medium text-foreground">
              {selectedResume.ocr_status || "not_needed"}
              {typeof selectedResume.page_count === "number"
                ? ` · ${selectedResume.page_count}p`
                : ""}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Characters / Retries</p>
            <p className="font-medium text-foreground">
              {typeof selectedResume.char_count === "number"
                ? `${selectedResume.char_count.toLocaleString()} chars`
                : "—"}{" "}
              · {selectedResume.retry_count} retries
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Processed</p>
            <p className="font-medium text-foreground">
              {formatShortDateTime(
                selectedResume.processing_completed_at ??
                  selectedResume.created_at
              )}
            </p>
          </div>
        </div>

        {selectedResume.parse_status === "failed" ? (
          <div
            role="alert"
            className="space-y-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-900"
          >
            <div className="flex items-start gap-2">
              <AlertCircle
                className="mt-0.5 size-4 shrink-0 text-red-600"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p className="font-semibold">
                  Resume parsing failed
                  {selectedResume.error_code
                    ? ` (${selectedResume.error_code})`
                    : ""}
                </p>
                <p className="text-red-800">
                  {selectedResume.error_message ||
                    "Extraction or AI parsing did not complete. You can inspect the raw document or retry parsing."}
                </p>
              </div>
            </div>
            {canWrite ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={retrying}
                onClick={() => void handleRetryParsing()}
                className="border-red-300 bg-white text-red-700 hover:bg-red-100"
              >
                {retrying ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                )}
                {retrying ? "Retrying parse..." : "Retry Resume Parsing"}
              </Button>
            ) : null}
          </div>
        ) : null}

        {selectedResume.prompt_injection_flags.length > 0 ? (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <ShieldAlert
              className="mt-0.5 size-4 shrink-0 text-amber-700"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">Untrusted Prompt Content Detected</p>
              <p className="mt-0.5 text-amber-800">
                Flags: {selectedResume.prompt_injection_flags.join(", ")}
              </p>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleDownload()}
            >
              <Download className="size-3.5" aria-hidden="true" />
              Signed Download
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={loadingUrl}
              onClick={() => void refreshSignedUrl()}
            >
              <RefreshCw
                className={`size-3.5 ${loadingUrl ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Refresh Link
            </Button>
          </div>
          {signedData?.signed_url ? (
            <a
              href={signedData.signed_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-hp-accent-text hover:underline"
            >
              Open in tab
              <ExternalLink className="size-3" aria-hidden="true" />
            </a>
          ) : null}
        </div>

        <Tabs
          value={activeView}
          onValueChange={(value) => {
            if (!selectedResume) return;
            setViewOverrides((prev) => ({
              ...prev,
              [selectedResume.id]: value as "document" | "text",
            }));
          }}
        >
          <TabsList className="w-full">
            <TabsTrigger value="document">
              <Eye className="size-3.5" aria-hidden="true" />
              {isPdf ? "PDF Preview" : "Document File"}
            </TabsTrigger>
            <TabsTrigger value="text">
              <FileText className="size-3.5" aria-hidden="true" />
              Extracted Text
            </TabsTrigger>
          </TabsList>

          <TabsContent value="document" className="mt-3">
            {loadingUrl ? (
              <div className="flex h-80 items-center justify-center rounded-lg border border-border bg-background text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin text-hp-accent-text" />
                Generating short-lived signed URL...
              </div>
            ) : urlError ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700">
                <p className="font-semibold">Signed preview unavailable</p>
                <p className="mt-1">{urlError}</p>
              </div>
            ) : isPdf && signedData?.signed_url ? (
              <div className="overflow-hidden rounded-lg border border-border bg-background">
                <iframe
                  src={signedData.signed_url}
                  title={`Resume preview for ${selectedResume.file_name}`}
                  className="h-[520px] w-full bg-white"
                />
              </div>
            ) : (
              <div className="space-y-3 rounded-lg border border-border bg-background p-5 text-center">
                <Badge variant="secondary">DOCX Document</Badge>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Browsers cannot render DOCX binaries inline inside an iframe. Switch to the{" "}
                  <strong className="text-foreground">Extracted Text</strong> tab to review the parsed document content, or download the original file via the private signed URL.
                </p>
                <div className="flex justify-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="accent"
                    onClick={() =>
                      setViewOverrides((prev) => ({
                        ...prev,
                        [selectedResume.id]: "text",
                      }))
                    }
                  >
                    View Extracted Text
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleDownload()}
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                    Download DOCX
                  </Button>
                </div>
              </div>
            )}
          </TabsContent>

          <TabsContent value="text" className="mt-3">
            {selectedResume.raw_text ? (
              <ScrollArea className="h-[520px] rounded-lg border border-border bg-background p-4">
                <pre className="font-mono text-xs leading-relaxed whitespace-pre-wrap text-foreground">
                  {selectedResume.raw_text}
                </pre>
              </ScrollArea>
            ) : (
              <div className="rounded-lg border border-dashed border-border bg-background p-6 text-center text-xs text-muted-foreground">
                No extracted text was stored for this document.
              </div>
            )}
          </TabsContent>
        </Tabs>

        <p className="text-xs text-muted-foreground">
          Files are stored in a private tenant-isolated bucket and accessed only via short-lived signed URLs ({signedData?.expires_in ?? 300}s TTL).
        </p>
      </CardContent>
    </Card>
  );
}
