import type {
  DuplicateCheckMatch,
  ResumeSummary,
  ResumeUploadItemResult,
  ResumeUploadResponse,
} from "@/lib/phase3-types";
import type { ResumeFileValidationResult } from "@/lib/resumes-api";

export type UploadQueueStatus =
  | "uploading"
  | "processing"
  | "parsed"
  | "duplicate"
  | "failed";

export interface UploadQueueItem {
  id: string;
  file?: File;
  fileName: string;
  fileSize: number;
  status: UploadQueueStatus;
  progress: number;
  resume?: ResumeSummary | null;
  candidateId?: string | null;
  duplicateMatch?: DuplicateCheckMatch | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  warnings: string[];
  ocrStatus?: string | null;
  isScanned?: boolean;
}

export function createQueueId(prefix: string, fileName: string, index: number): string {
  return `${prefix}-${Date.now()}-${index}-${fileName}`;
}

export function buildRejectedQueueItems(
  rejected: ResumeFileValidationResult[]
): UploadQueueItem[] {
  return rejected.map((item, index) => ({
    id: createQueueId("rejected", item.fileName, index),
    fileName: item.fileName,
    fileSize: 0,
    status: "failed",
    progress: 0,
    errorCode: item.errorCode ?? "validation_error",
    errorMessage: item.errorMessage ?? "File failed client-side validation.",
    warnings: [],
  }));
}

export function buildUploadingQueueItems(files: File[]): UploadQueueItem[] {
  return files.map((file, index) => ({
    id: createQueueId("upload", file.name, index),
    file,
    fileName: file.name,
    fileSize: file.size,
    status: "uploading",
    progress: 0,
    warnings: [],
  }));
}

export function updateQueueUploadProgress(
  queue: UploadQueueItem[],
  batchIds: Set<string>,
  percent: number
): UploadQueueItem[] {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  return queue.map((item) => {
    if (!batchIds.has(item.id)) return item;
    if (item.status !== "uploading" && item.status !== "processing") return item;
    return {
      ...item,
      progress: clamped,
      status: clamped >= 100 ? "processing" : "uploading",
    };
  });
}

export function applyUploadResponseToQueue(
  queue: UploadQueueItem[],
  batchIds: string[],
  response: ResumeUploadResponse
): UploadQueueItem[] {
  const indexByBatchId = new Map<string, number>();
  batchIds.forEach((id, index) => {
    indexByBatchId.set(id, index);
  });

  return queue.map((item) => {
    const batchIndex = indexByBatchId.get(item.id);
    if (batchIndex === undefined) return item;

    const result = response.results[batchIndex];

    if (!result) {
      return {
        ...item,
        status: "failed",
        progress: 100,
        errorCode: "missing_server_result",
        errorMessage: "Server did not return a processing result for this file.",
      };
    }

    return {
      ...item,
      status: result.status,
      progress: 100,
      resume: result.resume ?? null,
      candidateId:
        result.candidate_id ?? result.resume?.candidate_id ?? null,
      duplicateMatch: result.duplicate_match ?? null,
      errorCode: result.error_code ?? result.resume?.error_code ?? null,
      errorMessage:
        result.error_message ?? result.resume?.error_message ?? null,
      warnings: result.warnings ?? [],
      ocrStatus: result.resume?.ocr_status ?? null,
      isScanned: result.resume?.is_scanned ?? false,
    };
  });
}

export function applyUploadErrorToQueue(
  queue: UploadQueueItem[],
  batchIds: string[],
  errorCode: string,
  errorMessage: string
): UploadQueueItem[] {
  const batchIdSet = new Set(batchIds);
  return queue.map((item) => {
    if (!batchIdSet.has(item.id)) return item;
    return {
      ...item,
      status: "failed",
      progress: 0,
      errorCode,
      errorMessage,
    };
  });
}

export function applyRetryResultToQueue(
  queue: UploadQueueItem[],
  resumeId: string,
  result: ResumeUploadItemResult
): UploadQueueItem[] {
  return queue.map((item) => {
    if (item.resume?.id !== resumeId) return item;
    return {
      ...item,
      status: result.status,
      progress: 100,
      resume: result.resume ?? item.resume,
      candidateId:
        result.candidate_id ?? result.resume?.candidate_id ?? item.candidateId,
      duplicateMatch: result.duplicate_match ?? null,
      errorCode: result.error_code ?? result.resume?.error_code ?? null,
      errorMessage:
        result.error_message ?? result.resume?.error_message ?? null,
      warnings: result.warnings ?? [],
      ocrStatus: result.resume?.ocr_status ?? item.ocrStatus,
      isScanned: result.resume?.is_scanned ?? item.isScanned,
    };
  });
}

export function getDuplicateQueueItems(
  queue: UploadQueueItem[]
): UploadQueueItem[] {
  return queue.filter(
    (item) => item.status === "duplicate" && Boolean(item.file)
  );
}
