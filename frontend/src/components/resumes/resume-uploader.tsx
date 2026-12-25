"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CopyCheck,
  FileUp,
  Lock,
  RefreshCw,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";

import { formatShortDateTime } from "@/components/dashboard/dashboard-utils";
import {
  ResumeStatusBadge,
  getResumeFailureSummary,
} from "@/components/resumes/resume-status-badge";
import {
  applyRetryResultToQueue,
  applyUploadErrorToQueue,
  applyUploadResponseToQueue,
  buildRejectedQueueItems,
  buildUploadingQueueItems,
  getDuplicateQueueItems,
  updateQueueUploadProgress,
  type UploadQueueItem,
} from "@/components/resumes/resume-upload-helpers";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiError } from "@/lib/api";
import {
  formatFileSize,
  retryResume,
  uploadResumes,
  validateResumeFiles,
} from "@/lib/resumes-api";
import { cn } from "@/lib/utils";

export interface ResumeUploaderProps {
  organizationId?: string;
  accessToken?: string;
  canWrite: boolean;
  onUploadComplete: () => void;
}

export function ResumeUploader({
  organizationId,
  accessToken,
  canWrite,
  onUploadComplete,
}: ResumeUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [overallProgress, setOverallProgress] = useState<number>(0);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [retryingResumeId, setRetryingResumeId] = useState<string | null>(null);

  const duplicateItems = getDuplicateQueueItems(queue);

  async function processFiles(
    rawFiles: File[],
    options: { replaceDuplicate?: boolean; replaceQueueIds?: Set<string> } = {}
  ) {
    if (!canWrite) {
      toast.error("Your role has read-only access and cannot upload resumes.");
      return;
    }
    if (rawFiles.length === 0) return;

    const { validFiles, rejected } = validateResumeFiles(rawFiles);
    const rejectedItems = buildRejectedQueueItems(rejected);

    if (rejectedItems.length > 0) {
      toast.error(
        `${rejectedItems.length} file${rejectedItems.length === 1 ? "" : "s"} skipped by client-side validation.`
      );
    }

    const validFileInstances = validFiles as File[];
    const uploadingItems = buildUploadingQueueItems(validFileInstances);
    const batchIds = uploadingItems.map((item) => item.id);
    const batchIdSet = new Set(batchIds);

    setQueue((prev) => {
      const base = options.replaceQueueIds
        ? prev.filter((item) => !options.replaceQueueIds?.has(item.id))
        : prev;
      return [...uploadingItems, ...rejectedItems, ...base].slice(0, 30);
    });

    if (validFileInstances.length === 0) {
      return;
    }

    setIsUploading(true);
    setOverallProgress(0);

    try {
      const response = await uploadResumes(validFileInstances, {
        organizationId,
        accessToken,
        replaceDuplicate: options.replaceDuplicate,
        onProgress: (percent) => {
          setOverallProgress(percent);
          setQueue((prev) =>
            updateQueueUploadProgress(prev, batchIdSet, percent)
          );
        },
      });

      setQueue((prev) =>
        applyUploadResponseToQueue(prev, batchIds, response)
      );

      if (response.parsed_count > 0) {
        toast.success(
          `Parsed ${response.parsed_count} resume${response.parsed_count === 1 ? "" : "s"} successfully.`
        );
      }
      if (response.duplicate_count > 0 && !options.replaceDuplicate) {
        toast.warning(
          `${response.duplicate_count} duplicate file${response.duplicate_count === 1 ? "" : "s"} detected.`
        );
        setDuplicateDialogOpen(true);
      }
      if (response.failed_count > 0) {
        toast.error(
          `${response.failed_count} resume${response.failed_count === 1 ? "" : "s"} failed extraction or parsing.`
        );
      }

      onUploadComplete();
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "upload_failed";
      const message =
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Failed to upload resumes.";

      setQueue((prev) =>
        applyUploadErrorToQueue(prev, batchIds, code, message)
      );
      toast.error(message);
    } finally {
      setIsUploading(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (!canWrite || isUploading) return;
    const droppedFiles = Array.from(event.dataTransfer.files ?? []);
    void processFiles(droppedFiles);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selectedFiles = Array.from(event.target.files ?? []);
    event.target.value = "";
    void processFiles(selectedFiles);
  }

  async function handleReplaceDuplicates() {
    if (duplicateItems.length === 0) {
      setDuplicateDialogOpen(false);
      return;
    }
    const filesToReplace = duplicateItems
      .map((item) => item.file)
      .filter((file): file is File => Boolean(file));
    const replaceIds = new Set(duplicateItems.map((item) => item.id));
    setDuplicateDialogOpen(false);
    await processFiles(filesToReplace, {
      replaceDuplicate: true,
      replaceQueueIds: replaceIds,
    });
  }

  function handleSkipDuplicates() {
    const duplicateIds = new Set(duplicateItems.map((item) => item.id));
    setQueue((prev) => prev.filter((item) => !duplicateIds.has(item.id)));
    setDuplicateDialogOpen(false);
    toast.info("Skipped duplicate resumes.");
  }

  async function handleRetryQueueItem(resumeId: string) {
    setRetryingResumeId(resumeId);
    try {
      const result = await retryResume(resumeId, organizationId, accessToken);
      setQueue((prev) => applyRetryResultToQueue(prev, resumeId, result));
      if (result.status === "parsed") {
        toast.success(`Re-parsed ${result.file_name} successfully.`);
      } else {
        toast.error(
          result.error_message || `Retry failed for ${result.file_name}.`
        );
      }
      onUploadComplete();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Failed to retry parsing."
      );
    } finally {
      setRetryingResumeId(null);
    }
  }

  return (
    <>
      <Card className="border-[#E2E8F0] bg-white">
        <CardHeader className="border-b border-[#E2E8F0]">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">
                Upload &amp; Parse Resumes
              </CardTitle>
              <CardDescription>
                Drag and drop PDF or DOCX resumes (max 10 MB each). Files are
                SHA-256 deduplicated, stored privately, scanned for prompt
                injection, and structured with Gemini AI.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="font-mono text-[11px]">
                .pdf · .docx ≤ 10 MB
              </Badge>
              {queue.length > 0 && !isUploading ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setQueue([])}
                >
                  <Trash2 className="size-3.5" />
                  Clear log
                </Button>
              ) : null}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {!canWrite ? (
            <div className="flex items-start gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-sm">
              <Lock
                className="mt-0.5 size-4 shrink-0 text-[#667085]"
                aria-hidden="true"
              />
              <div>
                <p className="font-medium text-[#101828]">
                  Read-only access to Resume Library
                </p>
                <p className="mt-0.5 text-xs text-[#667085]">
                  Your organization role permits viewing and downloading
                  existing resumes, but uploading or re-parsing requires{" "}
                  <code className="font-mono text-[#101828]">
                    candidates:write
                  </code>{" "}
                  permission.
                </p>
              </div>
            </div>
          ) : (
            <div
              role="button"
              tabIndex={0}
              aria-label="Drop PDF or DOCX resumes here or click to select files"
              onClick={() => {
                if (!isUploading) fileInputRef.current?.click();
              }}
              onKeyDown={(event) => {
                if (
                  (event.key === "Enter" || event.key === " ") &&
                  !isUploading
                ) {
                  event.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (!isUploading) setIsDragging(true);
              }}
              onDragLeave={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setIsDragging(false);
              }}
              onDrop={handleDrop}
              className={cn(
                "group relative flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors outline-none focus-visible:ring-3 focus-visible:ring-[#635BFF]/25",
                isDragging
                  ? "border-[#635BFF] bg-[#635BFF]/5"
                  : "border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#635BFF]/50 hover:bg-slate-50/90",
                isUploading && "pointer-events-none opacity-80"
              )}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={handleFileChange}
                className="sr-only"
                aria-label="Select resume files"
              />
              <div className="flex size-12 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white text-[#635BFF] transition-colors group-hover:border-[#635BFF]/40">
                <UploadCloud className="size-6" aria-hidden="true" />
              </div>
              <p className="mt-3 text-sm font-semibold text-[#101828]">
                {isUploading
                  ? overallProgress >= 100
                    ? "Extracting text & structuring candidate profiles..."
                    : `Uploading resumes (${overallProgress}%)...`
                  : "Drag & drop resumes here, or browse files"}
              </p>
              <p className="mt-1 max-w-md text-xs text-[#667085]">
                Supports multi-file upload of{" "}
                <span className="font-medium text-[#101828]">.pdf</span> and{" "}
                <span className="font-medium text-[#101828]">.docx</span> up to
                10 MB per document.
              </p>
              <div className="mt-4">
                <Button
                  type="button"
                  variant="accent"
                  size="sm"
                  disabled={isUploading}
                  onClick={(event) => {
                    event.stopPropagation();
                    fileInputRef.current?.click();
                  }}
                >
                  <FileUp className="size-4" />
                  Select PDF / DOCX Files
                </Button>
              </div>
            </div>
          )}

          {isUploading ? (
            <div className="space-y-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#101828]">
                  {overallProgress >= 100
                    ? "Upload complete — running extraction & Gemini parsing"
                    : "Transferring files to HirePilot AI"}
                </span>
                <span className="font-mono font-semibold text-[#635BFF]">
                  {overallProgress}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                <motion.div
                  className="h-full rounded-full bg-[#635BFF]"
                  initial={{ width: 0 }}
                  animate={{ width: `${overallProgress}%` }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                />
              </div>
            </div>
          ) : null}

          {duplicateItems.length > 0 ? (
            <div
              role="alert"
              className="flex flex-col justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs sm:flex-row sm:items-center"
            >
              <div className="flex items-start gap-2.5">
                <CopyCheck
                  className="mt-0.5 size-4 shrink-0 text-amber-700"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-semibold text-[#101828]">
                    {duplicateItems.length} duplicate resume
                    {duplicateItems.length === 1 ? "" : "s"} detected via
                    SHA-256 checksum
                  </p>
                  <p className="mt-0.5 text-[#667085]">
                    Confirm whether to replace and re-parse the existing
                    workspace document(s) or skip them.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleSkipDuplicates}
                >
                  Skip
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="accent"
                  onClick={() => setDuplicateDialogOpen(true)}
                >
                  Review duplicates
                </Button>
              </div>
            </div>
          ) : null}

          {queue.length > 0 ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium tabular-nums text-[#667085]">
                  Recent upload batch ({queue.length})
                </p>
              </div>

              <ul className="space-y-2">
                {queue.map((item) => {
                  const failureInfo =
                    item.status === "failed"
                      ? getResumeFailureSummary({
                          errorCode: item.errorCode,
                          errorMessage: item.errorMessage,
                          ocrStatus: item.ocrStatus,
                          isScanned: item.isScanned,
                        })
                      : null;

                  return (
                    <motion.li
                      key={item.id}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.16, ease: "easeOut" }}
                      className="rounded-lg border border-[#E2E8F0] bg-white p-3"
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-medium text-[#101828]">
                              {item.fileName}
                            </p>
                            <ResumeStatusBadge status={item.status} />
                            {item.fileSize > 0 ? (
                              <span className="text-xs text-[#667085]">
                                {formatFileSize(item.fileSize)}
                              </span>
                            ) : null}
                          </div>

                          {item.status === "uploading" ? (
                            <p className="text-xs text-[#667085]">
                              Uploading... {item.progress}%
                            </p>
                          ) : item.status === "processing" ? (
                            <p className="text-xs text-[#635BFF]">
                              Running sandboxed extraction and Gemini parsing...
                            </p>
                          ) : item.status === "duplicate" &&
                            item.duplicateMatch ? (
                            <p className="text-xs text-amber-800">
                              Matches existing{" "}
                              <span className="font-medium">
                                {item.duplicateMatch.file_name}
                              </span>{" "}
                              ({item.duplicateMatch.parse_status}) uploaded{" "}
                              {formatShortDateTime(
                                item.duplicateMatch.created_at
                              )}
                              .
                            </p>
                          ) : failureInfo ? (
                            <div className="mt-1 flex items-start gap-1.5 text-xs text-red-700">
                              <AlertTriangle
                                className="mt-0.5 size-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>
                                <strong className="font-semibold">
                                  {failureInfo.title}:
                                </strong>{" "}
                                {failureInfo.detail}
                              </span>
                            </div>
                          ) : item.warnings.length > 0 ? (
                            <p className="text-xs text-amber-700">
                              {item.warnings.join(" · ")}
                            </p>
                          ) : item.status === "parsed" ? (
                            <p className="text-xs text-[#0F766E]">
                              Extracted and linked to candidate profile.
                            </p>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          {item.candidateId ? (
                            <Button asChild size="sm" variant="outline">
                              <Link href={`/candidates/${item.candidateId}`}>
                                View Candidate
                                <ArrowRight className="size-3.5" />
                              </Link>
                            </Button>
                          ) : null}

                          {item.status === "failed" &&
                          item.resume?.id &&
                          canWrite ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={retryingResumeId === item.resume.id}
                              onClick={() =>
                                void handleRetryQueueItem(item.resume!.id)
                              }
                            >
                              <RefreshCw
                                className={cn(
                                  "size-3.5",
                                  retryingResumeId === item.resume.id &&
                                    "animate-spin"
                                )}
                              />
                              Retry
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </motion.li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Dialog open={duplicateDialogOpen} onOpenChange={setDuplicateDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Duplicate Resume Detected</DialogTitle>
            <DialogDescription>
              One or more uploaded documents match an existing SHA-256 checksum
              in your organization&apos;s Resume Library. Choose whether to
              replace and re-parse them or skip uploading duplicates.
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-60 space-y-2 overflow-y-auto">
            {duplicateItems.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs"
              >
                <p className="font-semibold text-[#101828]">{item.fileName}</p>
                {item.duplicateMatch ? (
                  <p className="mt-1 text-[#667085]">
                    Existing file:{" "}
                    <span className="font-medium text-[#101828]">
                      {item.duplicateMatch.file_name}
                    </span>{" "}
                    · Status:{" "}
                    <span className="font-medium">
                      {item.duplicateMatch.parse_status}
                    </span>{" "}
                    · Uploaded:{" "}
                    {formatShortDateTime(item.duplicateMatch.created_at)}
                  </p>
                ) : null}
              </div>
            ))}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={handleSkipDuplicates}
            >
              Skip duplicates
            </Button>
            <Button
              type="button"
              variant="accent"
              onClick={() => void handleReplaceDuplicates()}
              disabled={isUploading}
            >
              Replace &amp; Re-parse
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
