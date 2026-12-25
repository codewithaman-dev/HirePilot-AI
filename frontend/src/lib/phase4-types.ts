import { z } from "zod";

export const JOB_STATUSES = [
  "draft",
  "open",
  "paused",
  "closed",
  "archived",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const jobStatusSchema = z.enum(JOB_STATUSES);

export function normalizeJobStatus(
  status: string | null | undefined
): JobStatus | undefined {
  if (!status) return undefined;
  const cleaned = status.trim().toLowerCase();
  if (cleaned === "active") return "open";
  if ((JOB_STATUSES as readonly string[]).includes(cleaned)) {
    return cleaned as JobStatus;
  }
  return undefined;
}

export const JOB_EMPLOYMENT_TYPES = [
  "Full-time",
  "Part-time",
  "Contract",
  "Internship",
  "Temporary",
] as const;

export const JOB_SORT_FIELDS = [
  "created_at",
  "updated_at",
  "title",
  "minimum_experience",
] as const;
export type JobSortField = (typeof JOB_SORT_FIELDS)[number];

export const JOB_SORT_ORDERS = ["asc", "desc"] as const;
export type JobSortOrder = (typeof JOB_SORT_ORDERS)[number];

export const SCORING_WEIGHT_KEYS = [
  "required_skills",
  "relevant_experience",
  "project_evidence",
  "education",
  "preferred_skills",
  "semantic_similarity",
] as const;
export type ScoringWeightKey = (typeof SCORING_WEIGHT_KEYS)[number];

export const SCORING_WEIGHT_LABELS: Record<ScoringWeightKey, string> = {
  required_skills: "Required skills",
  relevant_experience: "Relevant experience",
  project_evidence: "Project evidence",
  education: "Education",
  preferred_skills: "Preferred skills",
  semantic_similarity: "Semantic similarity",
};

export const DEFAULT_SCORING_WEIGHTS = {
  required_skills: 0.35,
  relevant_experience: 0.25,
  project_evidence: 0.15,
  education: 0.1,
  preferred_skills: 0.1,
  semantic_similarity: 0.05,
} as const;

export const scoringWeightsSchema = z
  .object({
    required_skills: z.number().min(0).max(1).optional().default(0.35),
    relevant_experience: z.number().min(0).max(1).optional().default(0.25),
    project_evidence: z.number().min(0).max(1).optional().default(0.15),
    education: z.number().min(0).max(1).optional().default(0.1),
    preferred_skills: z.number().min(0).max(1).optional().default(0.1),
    semantic_similarity: z.number().min(0).max(1).optional().default(0.05),
  })
  .refine(
    (weights) => {
      const sum =
        weights.required_skills +
        weights.relevant_experience +
        weights.project_evidence +
        weights.education +
        weights.preferred_skills +
        weights.semantic_similarity;
      return sum > 0;
    },
    { message: "At least one scoring weight must be greater than zero." }
  );

export type ScoringWeights = z.infer<typeof scoringWeightsSchema>;

export function normalizeScoringWeights(
  weights: Partial<Record<ScoringWeightKey, number>>
): ScoringWeights {
  const raw: ScoringWeights = {
    required_skills: Math.max(0, Number(weights.required_skills ?? 0)),
    relevant_experience: Math.max(0, Number(weights.relevant_experience ?? 0)),
    project_evidence: Math.max(0, Number(weights.project_evidence ?? 0)),
    education: Math.max(0, Number(weights.education ?? 0)),
    preferred_skills: Math.max(0, Number(weights.preferred_skills ?? 0)),
    semantic_similarity: Math.max(0, Number(weights.semantic_similarity ?? 0)),
  };

  const total =
    raw.required_skills +
    raw.relevant_experience +
    raw.project_evidence +
    raw.education +
    raw.preferred_skills +
    raw.semantic_similarity;

  if (!Number.isFinite(total) || total <= 0) {
    return { ...DEFAULT_SCORING_WEIGHTS };
  }

  const keys = Object.keys(DEFAULT_SCORING_WEIGHTS) as ScoringWeightKey[];
  const normalized = {
    required_skills: Number((raw.required_skills / total).toFixed(4)),
    relevant_experience: Number((raw.relevant_experience / total).toFixed(4)),
    project_evidence: Number((raw.project_evidence / total).toFixed(4)),
    education: Number((raw.education / total).toFixed(4)),
    preferred_skills: Number((raw.preferred_skills / total).toFixed(4)),
    semantic_similarity: Number((raw.semantic_similarity / total).toFixed(4)),
  };
  const roundedSum =
    normalized.required_skills +
    normalized.relevant_experience +
    normalized.project_evidence +
    normalized.education +
    normalized.preferred_skills +
    normalized.semantic_similarity;
  const residual = Number((1 - roundedSum).toFixed(4));
  if (residual !== 0) {
    let anchor: ScoringWeightKey = keys[0];
    for (const key of keys) {
      if (normalized[key] > normalized[anchor]) {
        anchor = key;
      }
    }
    normalized[anchor] = Number((normalized[anchor] + residual).toFixed(4));
  }
  return normalized;
}

export const analyzedJobRequirementsSchema = z.object({
  title: z.string().nullable().optional(),
  department: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  employment_type: z.string().nullable().optional(),
  required_skills: z.array(z.string()).optional().default([]),
  preferred_skills: z.array(z.string()).optional().default([]),
  minimum_experience: z.number().min(0).max(60).nullable().optional(),
  education_requirements: z.array(z.string()).optional().default([]),
  responsibilities: z.array(z.string()).optional().default([]),
  summary_notes: z.array(z.string()).optional().default([]),
  model_version: z.string().nullable().optional(),
});

export type AnalyzedJobRequirements = z.infer<
  typeof analyzedJobRequirementsSchema
>;

export const jobAnalyzeRequestSchema = z.object({
  description_text: z
    .string()
    .trim()
    .min(1, "Job description text is required for analysis"),
  title: z.string().trim().nullable().optional(),
});

export type JobAnalyzeRequest = z.infer<typeof jobAnalyzeRequestSchema>;

export const jobCreateRequestSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Job title is required")
    .max(200, "Job title must be 200 characters or fewer"),
  department: z.string().trim().max(120).nullable().optional(),
  location: z.string().trim().max(160).nullable().optional(),
  employment_type: z.string().trim().max(80).nullable().optional(),
  description_text: z
    .string()
    .trim()
    .min(1, "Job description is required")
    .max(30000, "Job description must be 30,000 characters or fewer"),
  required_skills: z.array(z.string().trim().min(1)).optional().default([]),
  preferred_skills: z.array(z.string().trim().min(1)).optional().default([]),
  minimum_experience: z.number().min(0).max(60).nullable().optional(),
  education_requirements: z
    .array(z.string().trim().min(1))
    .optional()
    .default([]),
  responsibilities: z.array(z.string().trim().min(1)).optional().default([]),
  scoring_weights: scoringWeightsSchema.optional(),
  requirements_json: z.record(z.string(), z.unknown()).optional(),
  rubric_json: z.record(z.string(), z.unknown()).optional(),
  ai_analyzed_at: z.string().nullable().optional(),
  status: jobStatusSchema.optional().default("draft"),
});

export type JobCreateRequest = z.input<typeof jobCreateRequestSchema>;

export const jobUpdateRequestSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Job title is required")
    .max(200, "Job title must be 200 characters or fewer")
    .optional(),
  department: z.string().trim().max(120).nullable().optional(),
  location: z.string().trim().max(160).nullable().optional(),
  employment_type: z.string().trim().max(80).nullable().optional(),
  description_text: z
    .string()
    .trim()
    .min(1, "Job description is required")
    .max(30000, "Job description must be 30,000 characters or fewer")
    .optional(),
  required_skills: z.array(z.string().trim().min(1)).optional(),
  preferred_skills: z.array(z.string().trim().min(1)).optional(),
  minimum_experience: z.number().min(0).max(60).nullable().optional(),
  education_requirements: z.array(z.string().trim().min(1)).optional(),
  responsibilities: z.array(z.string().trim().min(1)).optional(),
  scoring_weights: scoringWeightsSchema.optional(),
  requirements_json: z.record(z.string(), z.unknown()).optional(),
  rubric_json: z.record(z.string(), z.unknown()).optional(),
  ai_analyzed_at: z.string().nullable().optional(),
  status: jobStatusSchema.optional(),
});

export type JobUpdateRequest = z.input<typeof jobUpdateRequestSchema>;

export const jobSummarySchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  title: z.string(),
  department: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  employment_type: z.string().nullable().optional(),
  status: jobStatusSchema.optional().default("draft"),
  required_skills: z.array(z.string()).optional().default([]),
  preferred_skills: z.array(z.string()).optional().default([]),
  minimum_experience: z.number().nullable().optional(),
  scoring_weights: scoringWeightsSchema
    .optional()
    .default({ ...DEFAULT_SCORING_WEIGHTS }),
  match_count: z.number().int().nonnegative().optional().default(0),
  ai_analyzed_at: z.string().nullable().optional(),
  created_by: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});

export type JobSummary = z.infer<typeof jobSummarySchema>;

export const jobDetailResponseSchema = jobSummarySchema.extend({
  description_text: z.string(),
  education_requirements: z.array(z.string()).optional().default([]),
  responsibilities: z.array(z.string()).optional().default([]),
  requirements_json: z
    .record(z.string(), z.unknown())
    .optional()
    .default({}),
  rubric_json: z.record(z.string(), z.unknown()).optional().default({}),
});

export type JobDetailResponse = z.infer<typeof jobDetailResponseSchema>;

export const jobListResponseSchema = z.object({
  items: z.array(jobSummarySchema).optional().default([]),
  total: z.number().int().nonnegative().optional().default(0),
  page: z.number().int().positive().optional().default(1),
  page_size: z.number().int().positive().optional().default(20),
  total_pages: z.number().int().nonnegative().optional().default(0),
});

export type JobListResponse = z.infer<typeof jobListResponseSchema>;

export const jobDeleteResponseSchema = z.object({
  deleted: z.boolean().optional().default(true),
  job_id: z.string(),
  organization_id: z.string(),
  title: z.string().nullable().optional(),
});

export type JobDeleteResponse = z.infer<typeof jobDeleteResponseSchema>;

export const rubricComponentScoreSchema = z.object({
  criterion: z.string(),
  weight: z.number().min(0).max(1),
  raw_score: z.number().min(0).max(100),
  weighted_points: z.number().min(0).max(100),
  rationale: z.string().nullable().optional(),
});

export type RubricComponentScore = z.infer<typeof rubricComponentScoreSchema>;

export const evidenceCitationSchema = z.object({
  source: z.string(),
  snippet: z.string(),
  criterion: z.string().nullable().optional(),
});

export type EvidenceCitation = z.infer<typeof evidenceCitationSchema>;

export const rubricBreakdownSchema = z
  .union([
    z.array(rubricComponentScoreSchema),
    z.record(z.string(), rubricComponentScoreSchema),
  ])
  .transform((breakdown): RubricComponentScore[] =>
    Array.isArray(breakdown) ? breakdown : Object.values(breakdown)
  );

export function toRubricComponentList(
  breakdown: z.infer<typeof rubricBreakdownSchema> | undefined
): RubricComponentScore[] {
  if (!breakdown) return [];
  if (Array.isArray(breakdown)) return breakdown;
  return Object.values(breakdown);
}

export const candidateMatchItemSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  job_id: z.string(),
  candidate_id: z.string(),
  candidate_name: z.string().nullable().optional(),
  candidate_title: z.string().nullable().optional(),
  candidate_email: z.string().nullable().optional(),
  candidate_location: z.string().nullable().optional(),
  years_experience: z.number().nullable().optional(),
  pipeline_stage: z.string().nullable().optional(),
  overall_score: z.number().min(0).max(100),
  scoring_version: z.string().optional().default("v1.0"),
  model_version: z.string().nullable().optional(),
  required_skills_matched: z.array(z.string()).optional().default([]),
  missing_required_skills: z.array(z.string()).optional().default([]),
  preferred_skills_matched: z.array(z.string()).optional().default([]),
  experience_evidence: z.array(z.string()).optional().default([]),
  strengths: z.array(z.string()).optional().default([]),
  gaps: z.array(z.string()).optional().default([]),
  explanation: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? ""),
  limitations: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? ""),
  evidence_citations: z
    .array(evidenceCitationSchema)
    .optional()
    .default([]),
  rubric_breakdown: rubricBreakdownSchema.optional().default([]),
  semantic_similarity: z.number().min(0).max(1).nullable().optional(),
  weights_snapshot: scoringWeightsSchema
    .optional()
    .default({ ...DEFAULT_SCORING_WEIGHTS }),
  matched_at: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});

export type CandidateMatchItem = z.infer<typeof candidateMatchItemSchema>;

export const matchRunRequestSchema = z.object({
  candidate_ids: z.array(z.string()).nullable().optional(),
  weights: scoringWeightsSchema.nullable().optional(),
  refresh: z.boolean().optional().default(true),
});

export type MatchRunRequest = z.input<typeof matchRunRequestSchema>;

export const matchRunResponseSchema = z.object({
  job_id: z.string(),
  scoring_version: z.string().optional().default("v1.0"),
  model_version: z.string().nullable().optional(),
  weights_used: scoringWeightsSchema,
  matched_count: z.number().int().nonnegative(),
  generated_at: z.string().nullable().optional(),
  matches: z.array(candidateMatchItemSchema).optional().default([]),
});

export type MatchRunResponse = z.infer<typeof matchRunResponseSchema>;

export const matchListResponseSchema = z.object({
  job: jobSummarySchema,
  matches: z.array(candidateMatchItemSchema).optional().default([]),
  total: z.number().int().nonnegative().optional().default(0),
  scoring_version: z.string().optional().default("v1.0"),
  default_weights: scoringWeightsSchema
    .optional()
    .default({ ...DEFAULT_SCORING_WEIGHTS }),
});

export type MatchListResponse = z.infer<typeof matchListResponseSchema>;
