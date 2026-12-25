"use client";

import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";

import { formatShortDateTime } from "@/components/dashboard/dashboard-utils";
import {
  ResumeSignalsRow,
  ResumeStatusBadge,
  formatConfidencePercent,
  formatExtractionMethod,
  getResumeFailureSummary,
} from "@/components/resumes/resume-status-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ApiError } from "@/lib/api";
import type {
  ResumeListResponse,
  ResumeParseStatus,
  ResumeSummary,
} from "@/lib/phase3-types";
import {
  deleteResume,
  formatFileSize,
  getResumeSignedUrl,
  retryResume,
} from "@/lib/resumes-api";
import { cn } from "@/lib/utils";

const ResumePreviewDialog = dynamic(
  () =>
    import("@/components/resumes/resume-preview-dialog").then(
      (mod) => mod.ResumePreviewDialog
    ),
  { ssr: false }
);

export interface ResumeLibraryTableProps {
  data?: ResumeListResponse;
  isLoading: boolean;
  isFetching: boolean;
  error: ApiError | null;
  search: string;
  onSearchChange: (value: string) => void;
  statusFilter: ResumeParseStatus | "all";
  onStatusFilterChange: (value: ResumeParseStatus | "all") => void;
  page: number;
  onPageChange: (page: number) => void;
  onRefetch: () => void;
  onMutated: () => void;
  organizationId?: string;
  accessToken?: string;
  canWrite: boolean;
  canDelete: boolean;
}

export function ResumeLibraryTable({
  data,
  isLoading,
  isFetching,
  error,
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  page,
  onPageChange,
  onRefetch,
  onMutated,
  organizationId,
  accessToken,
  canWrite,
  canDelete,
}: ResumeLibraryTableProps) {
  const [previewResume, setPreviewResume] = useState<ResumeSummary | null>(
    null
  );
  const [pendingDelete, setPendingDelete] = useState<ResumeSummary | null>(
    null
  );
  const [isDeleting, setIsDeleting] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.total_pages ?? 0;
  const hasFilters = Boolean(search.trim()) || statusFilter !== "all";

  async function handleDownload(resume: ResumeSummary) {
    setDownloadingId(resume.id);
    try {
      const signed = await getResumeSignedUrl(
        resume.id,
        organizationId,
        300,
        accessToken
      );
      const link = document.createElement("a");
      link.href = signed.signed_url;
      link.download = signed.file_name || resume.file_name;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Unable to generate download link for resume."
      );
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleRetry(resume: ResumeSummary) {
    if (!canWrite) return;
    setRetryingId(resume.id);
    try {
      const result = await retryResume(resume.id, organizationId, accessToken);
      if (result.status === "parsed") {
        toast.success(`Successfully parsed ${resume.file_name}.`);
      } else {
        toast.error(
          result.error_message || `Retry failed for ${resume.file_name}.`
        );
      }
      onMutated();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to retry resume parsing."
      );
    } finally {
      setRetryingId(null);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || !canDelete) return;
    setIsDeleting(true);
    try {
      await deleteResume(pendingDelete.id, organizationId, accessToken);
      toast.success(`Deleted ${pendingDelete.file_name}.`);
      setPendingDelete(null);
      onMutated();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to delete resume."
      );
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <>
      <Card className="border-border bg-white">
        <CardHeader className="border-b border-border">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <CardTitle className="text-base">
                  Organization Resume Library
                </CardTitle>
                <Badge variant="secondary" className="font-mono text-xs">
                  {total}
                </Badge>
              </div>
              <CardDescription>
                Private tenant-scoped documents with extraction diagnostics,
                signed previews, and candidate links.
              </CardDescription>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={search}
                  onChange={(event) => onSearchChange(event.target.value)}
                  placeholder="Search filename or candidate..."
                  aria-label="Search resumes"
                  className="bg-background pr-8 pl-9"
                />
                {search ? (
                  <button
                    type="button"
                    onClick={() => onSearchChange("")}
                    aria-label="Clear resume search"
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-slate-200/70 hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                ) : null}
              </div>

              <Select
                value={statusFilter}
                onValueChange={(value) =>
                  onStatusFilterChange(value as ResumeParseStatus | "all")
                }
              >
                <SelectTrigger
                  className="w-full sm:w-44"
                  aria-label="Filter by parse status"
                >
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="parsed">Parsed</SelectItem>
                  <SelectItem value="processing">Processing</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="failed">Failed</SelectItem>
                </SelectContent>
              </Select>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRefetch}
                disabled={isFetching}
                className="shrink-0"
              >
                <RefreshCw
                  className={cn("size-3.5", isFetching && "animate-spin")}
                />
                Refresh
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <LoadingSkeleton variant="card" />
          ) : error ? (
            <ErrorState
              title="Unable to load Resume Library"
              message={error.message}
              code={error.code}
              requestId={error.requestId}
              onRetry={onRefetch}
              isRetrying={isFetching}
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={FileText}
              badge={hasFilters ? "No Matches" : "Empty Library"}
              title={
                hasFilters
                  ? "No resumes match your search or status filter"
                  : "No resumes uploaded in this organization yet"
              }
              description={
                hasFilters
                  ? "Try clearing your search term or switching the parse status filter back to All statuses."
                  : "Use the uploader above to ingest PDF or DOCX resumes. Parsed resumes automatically create structured candidate records."
              }
              action={
                hasFilters ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      onSearchChange("");
                      onStatusFilterChange("all");
                    }}
                  >
                    Reset filters
                  </Button>
                ) : undefined
              }
              className="border-dashed bg-background"
            />
          ) : (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.16 }}
              className="space-y-4"
            >
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Document</TableHead>
                      <TableHead>Status &amp; Method</TableHead>
                      <TableHead>Confidence &amp; Signals</TableHead>
                      <TableHead>Linked Candidate</TableHead>
                      <TableHead>Uploaded</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((resume) => {
                      const failureInfo =
                        resume.parse_status === "failed"
                          ? getResumeFailureSummary({
                              errorCode: resume.error_code,
                              errorMessage: resume.error_message,
                              ocrStatus: resume.ocr_status,
                              isScanned: resume.is_scanned,
                            })
                          : null;

                      return (
                        <TableRow key={resume.id}>
                          <TableCell className="max-w-xs whitespace-normal">
                            <div className="space-y-0.5">
                              <button
                                type="button"
                                onClick={() => setPreviewResume(resume)}
                                className="text-left font-medium text-foreground hover:text-hp-accent-text hover:underline"
                              >
                                {resume.file_name}
                              </button>
                              <p className="text-xs text-muted-foreground">
                                {formatFileSize(resume.file_size_bytes)}
                                {resume.page_count !== null &&
                                resume.page_count !== undefined
                                  ? ` · ${resume.page_count}p`
                                  : ""}
                                {resume.retry_count > 0
                                  ? ` · ${resume.retry_count} retr${resume.retry_count === 1 ? "y" : "ies"}`
                                  : ""}
                              </p>
                              {failureInfo ? (
                                <p className="mt-1 flex items-start gap-1 text-xs text-red-700">
                                  <AlertTriangle
                                    className="mt-0.5 size-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    <strong>{failureInfo.title}:</strong>{" "}
                                    {failureInfo.detail}
                                  </span>
                                </p>
                              ) : null}
                            </div>
                          </TableCell>

                          <TableCell className="whitespace-normal">
                            <div className="space-y-1">
                              <ResumeStatusBadge status={resume.parse_status} />
                              <p className="text-xs text-muted-foreground">
                                {formatExtractionMethod(
                                  resume.extraction_method,
                                  resume.ocr_status
                                )}
                              </p>
                            </div>
                          </TableCell>

                          <TableCell className="whitespace-normal">
                            <div className="space-y-1">
                              <span className="font-mono text-xs font-medium text-foreground">
                                {formatConfidencePercent(
                                  resume.confidence_score
                                )}
                              </span>
                              <ResumeSignalsRow resume={resume} />
                            </div>
                          </TableCell>

                          <TableCell>
                            {resume.candidate_id ? (
                              <Link
                                href={`/candidates/${resume.candidate_id}`}
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-hp-accent-text hover:underline"
                              >
                                <UserCheck
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                {resume.candidate_name || "View candidate"}
                              </Link>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>

                          <TableCell className="text-xs text-muted-foreground">
                            {formatShortDateTime(resume.created_at)}
                          </TableCell>

                          <TableCell className="text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setPreviewResume(resume)}
                              >
                                <Eye className="size-3.5" />
                                Preview
                              </Button>

                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Download ${resume.file_name}`}
                                disabled={downloadingId === resume.id}
                                onClick={() => void handleDownload(resume)}
                              >
                                <Download className="size-4 text-foreground" />
                              </Button>

                              {resume.parse_status === "failed" && canWrite ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={retryingId === resume.id}
                                  onClick={() => void handleRetry(resume)}
                                >
                                  <RefreshCw
                                    className={cn(
                                      "size-3.5",
                                      retryingId === resume.id && "animate-spin"
                                    )}
                                  />
                                  Retry
                                </Button>
                              ) : null}

                              {canDelete ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Delete ${resume.file_name}`}
                                  onClick={() => setPendingDelete(resume)}
                                  className="text-red-600 hover:bg-red-50 hover:text-red-700"
                                >
                                  <Trash2 className="size-4" />
                                </Button>
                              ) : null}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              <div className="space-y-3 md:hidden">
                {items.map((resume) => {
                  const failureInfo =
                    resume.parse_status === "failed"
                      ? getResumeFailureSummary({
                          errorCode: resume.error_code,
                          errorMessage: resume.error_message,
                          ocrStatus: resume.ocr_status,
                          isScanned: resume.is_scanned,
                        })
                      : null;

                  return (
                    <div
                      key={resume.id}
                      className="space-y-3 rounded-xl border border-border bg-background p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {resume.file_name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {formatFileSize(resume.file_size_bytes)} ·{" "}
                            {formatExtractionMethod(
                              resume.extraction_method,
                              resume.ocr_status
                            )}{" "}
                            · {formatShortDateTime(resume.created_at)}
                          </p>
                        </div>
                        <ResumeStatusBadge status={resume.parse_status} />
                      </div>

                      <ResumeSignalsRow resume={resume} />

                      {failureInfo ? (
                        <p className="rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-800">
                          <strong>{failureInfo.title}:</strong>{" "}
                          {failureInfo.detail}
                        </p>
                      ) : null}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        {resume.candidate_id ? (
                          <Link
                            href={`/candidates/${resume.candidate_id}`}
                            className="inline-flex items-center gap-1 text-xs font-medium text-hp-accent-text hover:underline"
                          >
                            <UserCheck className="size-3.5" />
                            {resume.candidate_name || "View candidate"}
                          </Link>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            No candidate linked
                          </span>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setPreviewResume(resume)}
                          >
                            <Eye className="size-3.5" />
                            Preview
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={downloadingId === resume.id}
                            onClick={() => void handleDownload(resume)}
                          >
                            <Download className="size-3.5" />
                            Download
                          </Button>
                          {resume.parse_status === "failed" && canWrite ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={retryingId === resume.id}
                              onClick={() => void handleRetry(resume)}
                            >
                              <RefreshCw
                                className={cn(
                                  "size-3.5",
                                  retryingId === resume.id && "animate-spin"
                                )}
                              />
                              Retry
                            </Button>
                          ) : null}
                          {canDelete ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Delete ${resume.file_name}`}
                              onClick={() => setPendingDelete(resume)}
                              className="text-red-600 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {totalPages > 1 ? (
                <div className="flex items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
                  <span>
                    Page <strong className="text-foreground">{page}</strong> of{" "}
                    <strong className="text-foreground">{totalPages}</strong> (
                    {total} total)
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => onPageChange(page - 1)}
                    >
                      <ChevronLeft className="size-3.5" />
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page >= totalPages}
                      onClick={() => onPageChange(page + 1)}
                    >
                      Next
                      <ChevronRight className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ) : null}
            </motion.div>
          )}
        </CardContent>
      </Card>

      <ResumePreviewDialog
        resume={previewResume}
        open={Boolean(previewResume)}
        onOpenChange={(open) => {
          if (!open) setPreviewResume(null);
        }}
        organizationId={organizationId}
        accessToken={accessToken}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title="Delete resume document?"
        description={
          pendingDelete
            ? `This permanently deletes "${pendingDelete.file_name}" from private storage and removes its resume metadata from your workspace.`
            : ""
        }
        confirmLabel="Delete Resume"
        destructive
        isConfirming={isDeleting}
        onConfirm={confirmDelete}
      />
    </>
  );
}
