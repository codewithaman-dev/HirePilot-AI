import { z } from "zod";

import { apiRequest } from "@/lib/api";
import {
  CANDIDATE_PIPELINE_STAGES,
  candidateDeleteResponseSchema,
  candidateDetailResponseSchema,
  candidateListResponseSchema,
  candidateUpdateInputSchema,
  resumeSignedUrlResponseSchema,
  resumeUploadItemResultSchema,
  type CandidateDeleteResponse,
  type CandidateDetailResponse,
  type CandidateListResponse,
  type CandidatePipelineStage,
  type CandidateUpdateInput,
  type ResumeSignedUrlResponse,
  type ResumeUploadItemResult,
} from "@/lib/phase3-types";

export interface ListCandidatesParams {
  search?: string;
  pipelineStage?: CandidatePipelineStage | "all" | string;
  parseStatus?: string;
  skill?: string;
  page?: number;
  pageSize?: number;
  organizationId?: string;
  accessToken?: string;
  signal?: AbortSignal;
}

export interface CandidatesFilterParams {
  search?: string;
  pipelineStage?: string;
  parseStatus?: string;
  skill?: string;
  page?: number;
  pageSize?: number;
}

export function buildCandidatesQueryString(params: CandidatesFilterParams): string {
  const searchParams = new URLSearchParams();

  const search = params.search?.trim();
  if (search) {
    searchParams.set("search", search);
  }

  const pipelineStage = params.pipelineStage?.trim();
  if (pipelineStage && pipelineStage !== "all") {
    searchParams.set("pipeline_stage", pipelineStage);
  }

  const parseStatus = params.parseStatus?.trim();
  if (parseStatus && parseStatus !== "all") {
    searchParams.set("parse_status", parseStatus);
  }

  const skill = params.skill?.trim();
  if (skill) {
    searchParams.set("skill", skill);
  }

  const page =
    typeof params.page === "number" && Number.isFinite(params.page)
      ? Math.max(1, Math.floor(params.page))
      : 1;
  const pageSize =
    typeof params.pageSize === "number" && Number.isFinite(params.pageSize)
      ? Math.min(100, Math.max(1, Math.floor(params.pageSize)))
      : 20;

  searchParams.set("page", String(page));
  searchParams.set("page_size", String(pageSize));

  return searchParams.toString();
}

export interface PaginationWindow {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  startItem: number;
  endItem: number;
  hasPrevious: boolean;
  hasNext: boolean;
  pageNumbers: number[];
}

export function getPaginationWindow(
  page: number,
  totalPages: number,
  total: number,
  pageSize: number
): PaginationWindow {
  const safeTotal = Math.max(0, Math.floor(total));
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const computedTotalPages =
    totalPages > 0 ? Math.floor(totalPages) : Math.ceil(safeTotal / safePageSize);
  const safeTotalPages = Math.max(computedTotalPages, safeTotal > 0 ? 1 : 0);
  const safePage =
    safeTotalPages > 0
      ? Math.min(Math.max(1, Math.floor(page)), safeTotalPages)
      : 1;

  const startItem = safeTotal === 0 ? 0 : (safePage - 1) * safePageSize + 1;
  const endItem =
    safeTotal === 0 ? 0 : Math.min(safeTotal, safePage * safePageSize);

  const pageNumbers: number[] = [];
  if (safeTotalPages > 0) {
    const startPage = Math.max(1, safePage - 2);
    const endPage = Math.min(safeTotalPages, startPage + 4);
    const adjustedStart = Math.max(1, endPage - 4);
    for (let current = adjustedStart; current <= endPage; current += 1) {
      pageNumbers.push(current);
    }
  }

  return {
    page: safePage,
    totalPages: safeTotalPages,
    total: safeTotal,
    pageSize: safePageSize,
    startItem,
    endItem,
    hasPrevious: safePage > 1,
    hasNext: safeTotalPages > 0 && safePage < safeTotalPages,
    pageNumbers,
  };
}

export function parseSkillsInput(raw: string): string[] {
  const seen = new Set<string>();
  const skills: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    skills.push(trimmed);
  }
  return skills;
}

export const candidateEditFormSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(1, "Candidate name is required")
    .max(160, "Candidate name must be 160 characters or fewer"),
  current_title: z
    .string()
    .trim()
    .max(160, "Title must be 160 characters or fewer"),
  pipeline_stage: z.enum(CANDIDATE_PIPELINE_STAGES),
  location: z
    .string()
    .trim()
    .max(160, "Location must be 160 characters or fewer"),
  email: z
    .string()
    .trim()
    .max(255, "Email must be 255 characters or fewer")
    .refine(
      (value) => value === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value),
      "Enter a valid email address"
    ),
  phone: z
    .string()
    .trim()
    .max(60, "Phone must be 60 characters or fewer"),
  years_experience: z
    .string()
    .trim()
    .refine((value) => {
      if (value === "") return true;
      const numeric = Number(value);
      return Number.isFinite(numeric) && numeric >= 0 && numeric <= 80;
    }, "Years of experience must be between 0 and 80"),
  summary: z
    .string()
    .trim()
    .max(5000, "Summary must be 5000 characters or fewer"),
  skills_text: z.string().max(4000, "Skills list is too long"),
  linkedin_url: z
    .string()
    .trim()
    .max(500, "URL must be 500 characters or fewer")
    .refine(
      (value) =>
        value === "" ||
        value.toLowerCase().startsWith("http://") ||
        value.toLowerCase().startsWith("https://"),
      "LinkedIn URL must start with http:// or https://"
    ),
  github_url: z
    .string()
    .trim()
    .max(500, "URL must be 500 characters or fewer")
    .refine(
      (value) =>
        value === "" ||
        value.toLowerCase().startsWith("http://") ||
        value.toLowerCase().startsWith("https://"),
      "GitHub URL must start with http:// or https://"
    ),
  portfolio_url: z
    .string()
    .trim()
    .max(500, "URL must be 500 characters or fewer")
    .refine(
      (value) =>
        value === "" ||
        value.toLowerCase().startsWith("http://") ||
        value.toLowerCase().startsWith("https://"),
      "Portfolio URL must start with http:// or https://"
    ),
});

export type CandidateEditFormValues = z.infer<typeof candidateEditFormSchema>;

export function toCandidateUpdatePayload(
  values: CandidateEditFormValues
): CandidateUpdateInput {
  const parsed = candidateEditFormSchema.parse(values);
  const yearsText = parsed.years_experience.trim();
  const payload: CandidateUpdateInput = {
    full_name: parsed.full_name,
    current_title: parsed.current_title || null,
    pipeline_stage: parsed.pipeline_stage,
    location: parsed.location || null,
    email: parsed.email || null,
    phone: parsed.phone || null,
    years_experience: yearsText === "" ? null : Number(yearsText),
    summary: parsed.summary || null,
    skills: parseSkillsInput(parsed.skills_text),
    linkedin_url: parsed.linkedin_url || null,
    github_url: parsed.github_url || null,
    portfolio_url: parsed.portfolio_url || null,
  };
  return candidateUpdateInputSchema.parse(payload);
}

export const candidatesQueryKeys = {
  all: ["candidates"] as const,
  lists: () => ["candidates", "list"] as const,
  list: (
    organizationId: string | undefined,
    filters: CandidatesFilterParams
  ) => ["candidates", "list", organizationId ?? "no-org", filters] as const,
  detail: (organizationId: string | undefined, candidateId: string) =>
    ["candidates", "detail", organizationId ?? "no-org", candidateId] as const,
};

export function listCandidates(
  params: ListCandidatesParams = {}
): Promise<CandidateListResponse> {
  const qs = buildCandidatesQueryString({
    search: params.search,
    pipelineStage: params.pipelineStage,
    parseStatus: params.parseStatus,
    skill: params.skill,
    page: params.page,
    pageSize: params.pageSize,
  });

  return apiRequest(`/api/v1/candidates?${qs}`, {
    schema: candidateListResponseSchema,
    requireAuth: true,
    organizationId: params.organizationId,
    accessToken: params.accessToken,
    signal: params.signal,
  });
}

export function getCandidate(
  candidateId: string,
  organizationId?: string,
  options?: { accessToken?: string; signal?: AbortSignal }
): Promise<CandidateDetailResponse> {
  return apiRequest(`/api/v1/candidates/${encodeURIComponent(candidateId)}`, {
    schema: candidateDetailResponseSchema,
    requireAuth: true,
    organizationId,
    accessToken: options?.accessToken,
    signal: options?.signal,
  });
}

export function updateCandidate(
  candidateId: string,
  payload: CandidateUpdateInput,
  organizationId?: string,
  options?: { accessToken?: string }
): Promise<CandidateDetailResponse> {
  const validatedPayload = candidateUpdateInputSchema.parse(payload);
  return apiRequest(`/api/v1/candidates/${encodeURIComponent(candidateId)}`, {
    method: "PATCH",
    body: validatedPayload,
    schema: candidateDetailResponseSchema,
    requireAuth: true,
    organizationId,
    accessToken: options?.accessToken,
  });
}

export function deleteCandidate(
  candidateId: string,
  organizationId?: string,
  options?: { deleteResumes?: boolean; accessToken?: string }
): Promise<CandidateDeleteResponse> {
  const deleteResumes = options?.deleteResumes ?? true;
  const qs = new URLSearchParams({
    delete_resumes: String(deleteResumes),
  }).toString();

  return apiRequest(
    `/api/v1/candidates/${encodeURIComponent(candidateId)}?${qs}`,
    {
      method: "DELETE",
      schema: candidateDeleteResponseSchema,
      requireAuth: true,
      organizationId,
      accessToken: options?.accessToken,
    }
  );
}

export function getResumeSignedUrl(
  resumeId: string,
  organizationId?: string,
  options?: { expiresIn?: number; accessToken?: string; signal?: AbortSignal }
): Promise<ResumeSignedUrlResponse> {
  const expiresIn = options?.expiresIn ?? 300;
  const qs = new URLSearchParams({
    expires_in: String(expiresIn),
  }).toString();

  return apiRequest(
    `/api/v1/resumes/${encodeURIComponent(resumeId)}/signed-url?${qs}`,
    {
      schema: resumeSignedUrlResponseSchema,
      requireAuth: true,
      organizationId,
      accessToken: options?.accessToken,
      signal: options?.signal,
    }
  );
}

export function retryCandidateResume(
  resumeId: string,
  organizationId?: string,
  options?: { accessToken?: string }
): Promise<ResumeUploadItemResult> {
  return apiRequest(
    `/api/v1/resumes/${encodeURIComponent(resumeId)}/retry`,
    {
      method: "POST",
      schema: resumeUploadItemResultSchema,
      requireAuth: true,
      organizationId,
      accessToken: options?.accessToken,
    }
  );
}
