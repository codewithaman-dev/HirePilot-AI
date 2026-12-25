import { z } from "zod";

import { apiRequest } from "@/lib/api";
import {
  DEFAULT_SCORING_WEIGHTS,
  JOB_STATUSES,
  analyzedJobRequirementsSchema,
  jobAnalyzeRequestSchema,
  jobCreateRequestSchema,
  jobDeleteResponseSchema,
  jobDetailResponseSchema,
  jobListResponseSchema,
  jobUpdateRequestSchema,
  normalizeJobStatus,
  normalizeScoringWeights,
  type AnalyzedJobRequirements,
  type JobAnalyzeRequest,
  type JobCreateRequest,
  type JobDeleteResponse,
  type JobDetailResponse,
  type JobListResponse,
  type JobSortField,
  type JobSortOrder,
  type JobStatus,
  type JobUpdateRequest,
  type ScoringWeights,
} from "@/lib/phase4-types";

export interface JobsFilterParams {
  search?: string;
  status?: JobStatus | "active" | "all" | string;
  employmentType?: string;
  department?: string;
  sortBy?: JobSortField;
  sortOrder?: JobSortOrder;
  page?: number;
  pageSize?: number;
}

export interface ListJobsParams extends JobsFilterParams {
  organizationId?: string;
  accessToken?: string;
  signal?: AbortSignal;
}

export function buildJobsQueryString(params: JobsFilterParams): string {
  const searchParams = new URLSearchParams();

  const search = params.search?.trim();
  if (search) {
    searchParams.set("search", search);
  }

  const rawStatus = params.status?.trim();
  if (rawStatus && rawStatus !== "all") {
    const normalizedStatus = normalizeJobStatus(rawStatus);
    if (normalizedStatus) {
      searchParams.set("status", normalizedStatus);
    }
  }

  const employmentType = params.employmentType?.trim();
  if (employmentType && employmentType !== "all") {
    searchParams.set("employment_type", employmentType);
  }

  const department = params.department?.trim();
  if (department && department !== "all") {
    searchParams.set("department", department);
  }

  if (params.sortBy) {
    searchParams.set("sort_by", params.sortBy);
  }

  if (params.sortOrder) {
    searchParams.set("sort_order", params.sortOrder);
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

export function parseStringListInput(raw: string): string[] {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const part of raw.split(/[\n,]+/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(trimmed);
  }
  return items;
}

export function parseLinesInput(raw: string): string[] {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.replace(/^[-*•]\s*/, "").trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(trimmed);
  }
  return items;
}

const weightPercentField = z
  .number({ message: "Enter a numeric weight percentage" })
  .min(0, "Weight cannot be negative")
  .max(100, "Weight cannot exceed 100%");

export const jobFormSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Job title is required")
      .max(200, "Job title must be 200 characters or fewer"),
    department: z
      .string()
      .trim()
      .max(120, "Department must be 120 characters or fewer"),
    location: z
      .string()
      .trim()
      .max(160, "Location must be 160 characters or fewer"),
    employment_type: z
      .string()
      .trim()
      .max(80, "Employment type must be 80 characters or fewer"),
    status: z.enum(JOB_STATUSES),
    description_text: z
      .string()
      .trim()
      .min(20, "Provide at least 20 characters for the job description")
      .max(30000, "Job description must be 30,000 characters or fewer"),
    required_skills_text: z
      .string()
      .max(4000, "Required skills list is too long"),
    preferred_skills_text: z
      .string()
      .max(4000, "Preferred skills list is too long"),
    minimum_experience: z
      .string()
      .trim()
      .refine((value) => {
        if (value === "") return true;
        const numeric = Number(value);
        return Number.isFinite(numeric) && numeric >= 0 && numeric <= 60;
      }, "Minimum experience must be between 0 and 60 years"),
    education_requirements_text: z
      .string()
      .max(4000, "Education requirements text is too long"),
    responsibilities_text: z
      .string()
      .max(8000, "Responsibilities text is too long"),
    weight_required_skills: weightPercentField,
    weight_relevant_experience: weightPercentField,
    weight_project_evidence: weightPercentField,
    weight_education: weightPercentField,
    weight_preferred_skills: weightPercentField,
    weight_semantic_similarity: weightPercentField,
  })
  .superRefine((values, ctx) => {
    const sum =
      values.weight_required_skills +
      values.weight_relevant_experience +
      values.weight_project_evidence +
      values.weight_education +
      values.weight_preferred_skills +
      values.weight_semantic_similarity;

    if (Math.abs(sum - 100) > 0.5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["weight_required_skills"],
        message: `Rubric weights must total 100% (currently ${sum.toFixed(0)}%)`,
      });
    }
  });

export type JobFormValues = z.infer<typeof jobFormSchema>;

export function getJobFormWeightSum(values: {
  weight_required_skills: number;
  weight_relevant_experience: number;
  weight_project_evidence: number;
  weight_education: number;
  weight_preferred_skills: number;
  weight_semantic_similarity: number;
}): number {
  return (
    (Number.isFinite(values.weight_required_skills)
      ? values.weight_required_skills
      : 0) +
    (Number.isFinite(values.weight_relevant_experience)
      ? values.weight_relevant_experience
      : 0) +
    (Number.isFinite(values.weight_project_evidence)
      ? values.weight_project_evidence
      : 0) +
    (Number.isFinite(values.weight_education) ? values.weight_education : 0) +
    (Number.isFinite(values.weight_preferred_skills)
      ? values.weight_preferred_skills
      : 0) +
    (Number.isFinite(values.weight_semantic_similarity)
      ? values.weight_semantic_similarity
      : 0)
  );
}

export function extractScoringWeightsFromForm(
  values: JobFormValues
): ScoringWeights {
  return normalizeScoringWeights({
    required_skills: values.weight_required_skills / 100,
    relevant_experience: values.weight_relevant_experience / 100,
    project_evidence: values.weight_project_evidence / 100,
    education: values.weight_education / 100,
    preferred_skills: values.weight_preferred_skills / 100,
    semantic_similarity: values.weight_semantic_similarity / 100,
  });
}

export function toJobCreatePayload(values: JobFormValues): JobCreateRequest {
  const parsed = jobFormSchema.parse(values);
  const minExpText = parsed.minimum_experience.trim();
  const payload: JobCreateRequest = {
    title: parsed.title,
    department: parsed.department || null,
    location: parsed.location || null,
    employment_type: parsed.employment_type || null,
    status: parsed.status,
    description_text: parsed.description_text,
    required_skills: parseStringListInput(parsed.required_skills_text),
    preferred_skills: parseStringListInput(parsed.preferred_skills_text),
    minimum_experience: minExpText === "" ? null : Number(minExpText),
    education_requirements: parseLinesInput(parsed.education_requirements_text),
    responsibilities: parseLinesInput(parsed.responsibilities_text),
    scoring_weights: extractScoringWeightsFromForm(parsed),
  };
  return jobCreateRequestSchema.parse(payload);
}

export function toJobUpdatePayload(values: JobFormValues): JobUpdateRequest {
  const parsed = jobFormSchema.parse(values);
  const minExpText = parsed.minimum_experience.trim();
  const payload: JobUpdateRequest = {
    title: parsed.title,
    department: parsed.department || null,
    location: parsed.location || null,
    employment_type: parsed.employment_type || null,
    status: parsed.status,
    description_text: parsed.description_text,
    required_skills: parseStringListInput(parsed.required_skills_text),
    preferred_skills: parseStringListInput(parsed.preferred_skills_text),
    minimum_experience: minExpText === "" ? null : Number(minExpText),
    education_requirements: parseLinesInput(parsed.education_requirements_text),
    responsibilities: parseLinesInput(parsed.responsibilities_text),
    scoring_weights: extractScoringWeightsFromForm(parsed),
  };
  return jobUpdateRequestSchema.parse(payload);
}

export function getDefaultJobFormValues(
  job?: Partial<JobDetailResponse> | null
): JobFormValues {
  const weights = job?.scoring_weights ?? DEFAULT_SCORING_WEIGHTS;
  return {
    title: job?.title ?? "",
    department: job?.department ?? "",
    location: job?.location ?? "",
    employment_type: job?.employment_type ?? "Full-time",
    status: job?.status ?? "open",
    description_text: job?.description_text ?? "",
    required_skills_text: (job?.required_skills ?? []).join(", "),
    preferred_skills_text: (job?.preferred_skills ?? []).join(", "),
    minimum_experience:
      typeof job?.minimum_experience === "number"
        ? String(job.minimum_experience)
        : "",
    education_requirements_text: (job?.education_requirements ?? []).join("\n"),
    responsibilities_text: (job?.responsibilities ?? []).join("\n"),
    weight_required_skills: Math.round((weights.required_skills ?? 0.35) * 100),
    weight_relevant_experience: Math.round(
      (weights.relevant_experience ?? 0.25) * 100
    ),
    weight_project_evidence: Math.round(
      (weights.project_evidence ?? 0.15) * 100
    ),
    weight_education: Math.round((weights.education ?? 0.1) * 100),
    weight_preferred_skills: Math.round(
      (weights.preferred_skills ?? 0.1) * 100
    ),
    weight_semantic_similarity: Math.round(
      (weights.semantic_similarity ?? 0.05) * 100
    ),
  };
}

export const jobsQueryKeys = {
  all: ["jobs"] as const,
  lists: () => ["jobs", "list"] as const,
  list: (organizationId: string | undefined, filters: JobsFilterParams) =>
    ["jobs", "list", organizationId ?? "no-org", filters] as const,
  detail: (organizationId: string | undefined, jobId: string) =>
    ["jobs", "detail", organizationId ?? "no-org", jobId] as const,
};

export function listJobs(params: ListJobsParams = {}): Promise<JobListResponse> {
  const qs = buildJobsQueryString({
    search: params.search,
    status: params.status,
    employmentType: params.employmentType,
    department: params.department,
    sortBy: params.sortBy,
    sortOrder: params.sortOrder,
    page: params.page,
    pageSize: params.pageSize,
  });

  return apiRequest(`/api/v1/jobs?${qs}`, {
    schema: jobListResponseSchema,
    requireAuth: true,
    organizationId: params.organizationId,
    accessToken: params.accessToken,
    signal: params.signal,
  });
}

export function getJob(
  jobId: string,
  organizationId?: string,
  options?: { accessToken?: string; signal?: AbortSignal }
): Promise<JobDetailResponse> {
  return apiRequest(`/api/v1/jobs/${encodeURIComponent(jobId)}`, {
    schema: jobDetailResponseSchema,
    requireAuth: true,
    organizationId,
    accessToken: options?.accessToken,
    signal: options?.signal,
  });
}

export function createJob(
  payload: JobCreateRequest,
  organizationId?: string,
  options?: { accessToken?: string }
): Promise<JobDetailResponse> {
  const validatedPayload = jobCreateRequestSchema.parse(payload);
  return apiRequest("/api/v1/jobs", {
    method: "POST",
    body: validatedPayload,
    schema: jobDetailResponseSchema,
    requireAuth: true,
    organizationId,
    accessToken: options?.accessToken,
  });
}

export function updateJob(
  jobId: string,
  payload: JobUpdateRequest,
  organizationId?: string,
  options?: { accessToken?: string }
): Promise<JobDetailResponse> {
  const validatedPayload = jobUpdateRequestSchema.parse(payload);
  return apiRequest(`/api/v1/jobs/${encodeURIComponent(jobId)}`, {
    method: "PATCH",
    body: validatedPayload,
    schema: jobDetailResponseSchema,
    requireAuth: true,
    organizationId,
    accessToken: options?.accessToken,
  });
}

export function archiveJob(
  jobId: string,
  organizationId?: string,
  options?: { accessToken?: string }
): Promise<JobDetailResponse> {
  return apiRequest(`/api/v1/jobs/${encodeURIComponent(jobId)}/archive`, {
    method: "POST",
    schema: jobDetailResponseSchema,
    requireAuth: true,
    organizationId,
    accessToken: options?.accessToken,
  });
}

export function deleteJob(
  jobId: string,
  organizationId?: string,
  options?: { accessToken?: string }
): Promise<JobDeleteResponse> {
  return apiRequest(`/api/v1/jobs/${encodeURIComponent(jobId)}`, {
    method: "DELETE",
    schema: jobDeleteResponseSchema,
    requireAuth: true,
    organizationId,
    accessToken: options?.accessToken,
  });
}

export function analyzeJobDescription(
  payload: JobAnalyzeRequest,
  organizationId?: string,
  options?: { accessToken?: string }
): Promise<AnalyzedJobRequirements> {
  const validatedPayload = jobAnalyzeRequestSchema.parse(payload);
  return apiRequest("/api/v1/jobs/analyze", {
    method: "POST",
    body: validatedPayload,
    schema: analyzedJobRequirementsSchema,
    requireAuth: true,
    organizationId,
    accessToken: options?.accessToken,
  });
}
