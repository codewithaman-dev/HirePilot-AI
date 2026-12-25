import { z } from "zod";

import { ApiError, apiRequest } from "@/lib/api";
import { env } from "@/lib/env";
import {
  resumeDeleteResponseSchema,
  resumeListResponseSchema,
  resumeSignedUrlResponseSchema,
  resumeUploadItemResultSchema,
  resumeUploadResponseSchema,
  type ResumeDeleteResponse,
  type ResumeListResponse,
  type ResumeParseStatus,
  type ResumeSignedUrlResponse,
  type ResumeUploadItemResult,
  type ResumeUploadResponse,
} from "@/lib/phase3-types";
import { createClient } from "@/lib/supabase/client";

export const MAX_RESUME_FILE_SIZE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_RESUME_EXTENSIONS = [".pdf", ".docx"] as const;
export const ALLOWED_RESUME_MIME_BY_EXTENSION: Record<
  (typeof ALLOWED_RESUME_EXTENSIONS)[number],
  readonly string[]
> = {
  ".pdf": ["application/pdf", "application/octet-stream"],
  ".docx": [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/zip",
    "application/octet-stream",
  ],
};

export type ResumeValidationErrorCode =
  | "empty_file"
  | "unsupported_extension"
  | "invalid_mime_type"
  | "file_too_large";

export interface ResumeFileValidationResult {
  valid: boolean;
  fileName: string;
  extension?: (typeof ALLOWED_RESUME_EXTENSIONS)[number];
  errorCode?: ResumeValidationErrorCode;
  errorMessage?: string;
}

export function getFileExtension(fileName: string): string {
  const trimmed = fileName.trim().toLowerCase();
  const dotIndex = trimmed.lastIndexOf(".");
  if (dotIndex < 0) return "";
  return trimmed.slice(dotIndex);
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateResumeFile(
  file: Pick<File, "name" | "size" | "type">
): ResumeFileValidationResult {
  const fileName = file.name || "unnamed";
  const ext = getFileExtension(fileName);

  if (
    ext !== ".pdf" &&
    ext !== ".docx"
  ) {
    return {
      valid: false,
      fileName,
      errorCode: "unsupported_extension",
      errorMessage: `Unsupported file type "${ext || "unknown"}". Only .pdf and .docx resumes are allowed.`,
    };
  }

  const normalizedMime = (file.type || "").trim().toLowerCase();
  const allowedMimes = ALLOWED_RESUME_MIME_BY_EXTENSION[ext];
  if (normalizedMime && !allowedMimes.includes(normalizedMime)) {
    return {
      valid: false,
      fileName,
      extension: ext,
      errorCode: "invalid_mime_type",
      errorMessage: `Invalid MIME type "${file.type}" for ${ext.toUpperCase()} resume.`,
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      fileName,
      extension: ext,
      errorCode: "empty_file",
      errorMessage: "File is empty (0 bytes) and cannot be parsed.",
    };
  }

  if (file.size > MAX_RESUME_FILE_SIZE_BYTES) {
    return {
      valid: false,
      fileName,
      extension: ext,
      errorCode: "file_too_large",
      errorMessage: `File size (${formatFileSize(file.size)}) exceeds the 10 MB limit.`,
    };
  }

  return {
    valid: true,
    fileName,
    extension: ext,
  };
}

export function validateResumeFiles(
  files: ReadonlyArray<Pick<File, "name" | "size" | "type">>
): {
  validFiles: Array<Pick<File, "name" | "size" | "type">>;
  rejected: ResumeFileValidationResult[];
} {
  const validFiles: Array<Pick<File, "name" | "size" | "type">> = [];
  const rejected: ResumeFileValidationResult[] = [];

  for (const file of files) {
    const result = validateResumeFile(file);
    if (result.valid) {
      validFiles.push(file);
    } else {
      rejected.push(result);
    }
  }

  return { validFiles, rejected };
}

async function resolveAccessToken(explicitToken?: string): Promise<string | null> {
  if (explicitToken) {
    return explicitToken;
  }
  if (typeof window === "undefined") {
    return null;
  }
  const supabase = createClient();
  if (!supabase) {
    return null;
  }
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

const backendErrorEnvelopeSchema = z.object({
  detail: z.unknown().optional(),
  error: z
    .object({
      code: z.string().optional(),
      message: z.string().optional(),
      request_id: z.string().optional(),
      details: z.unknown().optional(),
    })
    .optional(),
});

export interface ListResumesParams {
  parseStatus?: ResumeParseStatus | "all";
  search?: string;
  page?: number;
  pageSize?: number;
  organizationId?: string;
  accessToken?: string;
  signal?: AbortSignal;
}

export async function listResumes(
  params?: ListResumesParams
): Promise<ResumeListResponse> {
  const searchParams = new URLSearchParams();
  if (params?.parseStatus && params.parseStatus !== "all") {
    searchParams.set("parse_status", params.parseStatus);
  }
  if (params?.search?.trim()) {
    searchParams.set("search", params.search.trim());
  }
  if (params?.page) {
    searchParams.set("page", String(params.page));
  }
  if (params?.pageSize) {
    searchParams.set("page_size", String(params.pageSize));
  }

  const qs = searchParams.toString();
  const path = qs ? `/api/v1/resumes?${qs}` : "/api/v1/resumes";

  return apiRequest(path, {
    schema: resumeListResponseSchema,
    requireAuth: true,
    organizationId: params?.organizationId,
    accessToken: params?.accessToken,
    signal: params?.signal,
  });
}

export interface UploadResumesOptions {
  organizationId?: string;
  accessToken?: string;
  replaceDuplicate?: boolean;
  allowDuplicate?: boolean;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export async function uploadResumes(
  files: File[],
  options: UploadResumesOptions = {}
): Promise<ResumeUploadResponse> {
  if (files.length === 0) {
    return {
      results: [],
      total_files: 0,
      parsed_count: 0,
      duplicate_count: 0,
      failed_count: 0,
    };
  }

  const token = await resolveAccessToken(options.accessToken);
  if (!token) {
    throw new ApiError({
      status: 401,
      code: "unauthenticated",
      message: "Sign in to upload resumes to your organization workspace.",
    });
  }

  const formData = new FormData();
  for (const file of files) {
    formData.append("files", file, file.name);
  }
  if (options.replaceDuplicate !== undefined) {
    formData.append("replace_duplicate", String(options.replaceDuplicate));
  }
  if (options.allowDuplicate !== undefined) {
    formData.append("allow_duplicate", String(options.allowDuplicate));
  }

  const url = `${env.apiUrl}/api/v1/resumes/upload`;

  return new Promise<ResumeUploadResponse>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url, true);
    xhr.setRequestHeader("Accept", "application/json");
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    if (options.organizationId) {
      xhr.setRequestHeader("X-Organization-Id", options.organizationId);
    }

    const abortHandler = () => {
      xhr.abort();
    };
    if (options.signal) {
      if (options.signal.aborted) {
        reject(
          new ApiError({
            status: 0,
            code: "aborted",
            message: "Resume upload was cancelled.",
          })
        );
        return;
      }
      options.signal.addEventListener("abort", abortHandler, { once: true });
    }

    const cleanup = () => {
      if (options.signal) {
        options.signal.removeEventListener("abort", abortHandler);
      }
    };

    if (xhr.upload && typeof options.onProgress === "function") {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          const percent = Math.max(
            0,
            Math.min(100, Math.round((event.loaded / event.total) * 100))
          );
          options.onProgress?.(percent);
        }
      };
    }

    xhr.onerror = () => {
      cleanup();
      reject(
        new ApiError({
          status: 0,
          code: "network_error",
          message: "Network error while uploading resumes to HirePilot API.",
        })
      );
    };

    xhr.onabort = () => {
      cleanup();
      reject(
        new ApiError({
          status: 0,
          code: "aborted",
          message: "Resume upload was cancelled.",
        })
      );
    };

    xhr.onload = () => {
      cleanup();
      const requestId = xhr.getResponseHeader("X-Request-ID") ?? undefined;
      let payload: unknown = null;
      const responseText = xhr.responseText ?? "";
      if (responseText) {
        try {
          payload = JSON.parse(responseText);
        } catch {
          payload = { detail: responseText };
        }
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        const parsedErr = backendErrorEnvelopeSchema.safeParse(payload);
        const errObj = parsedErr.success ? parsedErr.data.error : undefined;
        const rawDetail = parsedErr.success ? parsedErr.data.detail : undefined;
        const message =
          errObj?.message ||
          (typeof rawDetail === "string" ? rawDetail : undefined) ||
          `Upload failed with status ${xhr.status}`;

        reject(
          new ApiError({
            status: xhr.status,
            code: errObj?.code ?? `http_${xhr.status}`,
            message,
            requestId: errObj?.request_id ?? requestId,
            details: errObj?.details ?? rawDetail,
          })
        );
        return;
      }

      options.onProgress?.(100);
      const validated = resumeUploadResponseSchema.safeParse(payload);
      if (!validated.success) {
        reject(
          new ApiError({
            status: xhr.status,
            code: "invalid_response_schema",
            message:
              "Received an unexpected upload response format from HirePilot API.",
            requestId,
            details: validated.error.flatten(),
          })
        );
        return;
      }

      resolve(validated.data);
    };

    xhr.send(formData);
  });
}

export async function retryResume(
  resumeId: string,
  organizationId?: string,
  accessToken?: string
): Promise<ResumeUploadItemResult> {
  return apiRequest(`/api/v1/resumes/${encodeURIComponent(resumeId)}/retry`, {
    method: "POST",
    schema: resumeUploadItemResultSchema,
    requireAuth: true,
    organizationId,
    accessToken,
  });
}

export async function getResumeSignedUrl(
  resumeId: string,
  organizationId?: string,
  expiresIn = 300,
  accessToken?: string
): Promise<ResumeSignedUrlResponse> {
  const qs = new URLSearchParams({ expires_in: String(expiresIn) }).toString();
  return apiRequest(
    `/api/v1/resumes/${encodeURIComponent(resumeId)}/signed-url?${qs}`,
    {
      schema: resumeSignedUrlResponseSchema,
      requireAuth: true,
      organizationId,
      accessToken,
    }
  );
}

export async function deleteResume(
  resumeId: string,
  organizationId?: string,
  accessToken?: string
): Promise<ResumeDeleteResponse> {
  return apiRequest(`/api/v1/resumes/${encodeURIComponent(resumeId)}`, {
    method: "DELETE",
    schema: resumeDeleteResponseSchema,
    requireAuth: true,
    organizationId,
    accessToken,
  });
}
