import { z } from "zod";

export const CANDIDATE_PIPELINE_STAGES = [
  "new",
  "parsed",
  "matched",
  "interviewing",
  "offer",
  "hired",
  "rejected",
] as const;
export type CandidatePipelineStage = (typeof CANDIDATE_PIPELINE_STAGES)[number];

export const RESUME_PARSE_STATUSES = [
  "pending",
  "processing",
  "parsed",
  "failed",
] as const;
export type ResumeParseStatus = (typeof RESUME_PARSE_STATUSES)[number];

export const RESUME_UPLOAD_ITEM_STATUSES = [
  "parsed",
  "failed",
  "duplicate",
  "processing",
] as const;
export type ResumeUploadItemStatus =
  (typeof RESUME_UPLOAD_ITEM_STATUSES)[number];

export const RESUME_EXTRACTION_METHODS = [
  "pypdf",
  "python_docx",
  "ocr",
  "none",
] as const;
export type ResumeExtractionMethod = (typeof RESUME_EXTRACTION_METHODS)[number];

export const RESUME_OCR_STATUSES = [
  "not_needed",
  "succeeded",
  "unavailable",
  "failed",
] as const;
export type ResumeOcrStatus = (typeof RESUME_OCR_STATUSES)[number];

export const FIELD_CONFIDENCE_STATUSES = [
  "verified",
  "uncertain",
  "missing",
] as const;
export type FieldConfidenceStatus = (typeof FIELD_CONFIDENCE_STATUSES)[number];

export const parsedEducationItemSchema = z.object({
  institution: z.string().nullable().optional(),
  degree: z.string().nullable().optional(),
  field_of_study: z.string().nullable().optional(),
  start_date: z.string().nullable().optional(),
  end_date: z.string().nullable().optional(),
  gpa: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  highlights: z.array(z.string()).optional().default([]),
});

export const parsedWorkExperienceItemSchema = z.object({
  company: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  start_date: z.string().nullable().optional(),
  end_date: z.string().nullable().optional(),
  is_current: z.boolean().optional().default(false),
  duration_months: z.number().int().min(0).nullable().optional(),
  summary: z.string().nullable().optional(),
  highlights: z.array(z.string()).optional().default([]),
});

export const parsedProjectItemSchema = z.object({
  name: z.string().nullable().optional(),
  role: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  technologies: z.array(z.string()).optional().default([]),
  url: z.string().nullable().optional(),
  start_date: z.string().nullable().optional(),
  end_date: z.string().nullable().optional(),
});

export const parsedCertificationItemSchema = z.object({
  name: z.string().nullable().optional(),
  issuer: z.string().nullable().optional(),
  issue_date: z.string().nullable().optional(),
  expiry_date: z.string().nullable().optional(),
  credential_id: z.string().nullable().optional(),
  credential_url: z.string().nullable().optional(),
});

export const fieldConfidenceSchema = z.object({
  score: z.number().min(0).max(1),
  status: z.enum(FIELD_CONFIDENCE_STATUSES),
  note: z.string().nullable().optional(),
});

export const parsedResumeDataSchema = z.object({
  full_name: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  current_title: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
  skills: z.array(z.string()).optional().default([]),
  education: z.array(parsedEducationItemSchema).optional().default([]),
  work_experience: z
    .array(parsedWorkExperienceItemSchema)
    .optional()
    .default([]),
  projects: z.array(parsedProjectItemSchema).optional().default([]),
  certifications: z.array(parsedCertificationItemSchema).optional().default([]),
  years_experience: z.number().min(0).max(80).nullable().optional(),
  years_experience_evidence: z.string().nullable().optional(),
  portfolio_url: z.string().nullable().optional(),
  linkedin_url: z.string().nullable().optional(),
  github_url: z.string().nullable().optional(),
  field_confidence: z
    .record(z.string(), fieldConfidenceSchema)
    .optional()
    .default({}),
  overall_confidence: z.number().min(0).max(1).optional().default(0),
  uncertainty_notes: z.array(z.string()).optional().default([]),
  evidence_snippets: z.array(z.string()).optional().default([]),
});

export const duplicateCheckMatchSchema = z.object({
  resume_id: z.string(),
  candidate_id: z.string().nullable().optional(),
  file_name: z.string(),
  sha256_hash: z.string(),
  parse_status: z.string(),
  created_at: z.string().nullable().optional(),
});

export const resumeSummarySchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  candidate_id: z.string().nullable().optional(),
  candidate_name: z.string().nullable().optional(),
  file_name: z.string(),
  mime_type: z.string(),
  file_size_bytes: z.number().int().nonnegative(),
  sha256_hash: z.string().nullable().optional(),
  storage_bucket: z.string().optional().default("resumes"),
  storage_path: z.string(),
  parse_status: z.enum(RESUME_PARSE_STATUSES).optional().default("pending"),
  extraction_method: z.string().nullable().optional(),
  is_scanned: z.boolean().optional().default(false),
  ocr_attempted: z.boolean().optional().default(false),
  ocr_status: z.string().nullable().optional(),
  page_count: z.number().int().nullable().optional(),
  char_count: z.number().int().nullable().optional(),
  confidence_score: z.number().nullable().optional(),
  error_code: z.string().nullable().optional(),
  error_message: z.string().nullable().optional(),
  prompt_injection_flags: z.array(z.string()).optional().default([]),
  retry_count: z.number().int().optional().default(0),
  processing_started_at: z.string().nullable().optional(),
  processing_completed_at: z.string().nullable().optional(),
  uploaded_by: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});

export const resumeListResponseSchema = z.object({
  items: z.array(resumeSummarySchema).optional().default([]),
  total: z.number().int().optional().default(0),
  page: z.number().int().optional().default(1),
  page_size: z.number().int().optional().default(20),
  total_pages: z.number().int().optional().default(0),
});

export const resumeUploadItemResultSchema = z.object({
  file_name: z.string(),
  status: z.enum(RESUME_UPLOAD_ITEM_STATUSES),
  resume: resumeSummarySchema.nullable().optional(),
  candidate_id: z.string().nullable().optional(),
  duplicate_match: duplicateCheckMatchSchema.nullable().optional(),
  error_code: z.string().nullable().optional(),
  error_message: z.string().nullable().optional(),
  warnings: z.array(z.string()).optional().default([]),
});

export const resumeUploadResponseSchema = z.object({
  results: z.array(resumeUploadItemResultSchema).optional().default([]),
  total_files: z.number().int().optional().default(0),
  parsed_count: z.number().int().optional().default(0),
  duplicate_count: z.number().int().optional().default(0),
  failed_count: z.number().int().optional().default(0),
});

export const resumeSignedUrlResponseSchema = z.object({
  resume_id: z.string(),
  file_name: z.string(),
  mime_type: z.string(),
  signed_url: z.string(),
  expires_in: z.number().int().optional().default(300),
  expires_at: z.string().nullable().optional(),
});

export const resumeDeleteResponseSchema = z.object({
  deleted: z.boolean().optional().default(true),
  resume_id: z.string(),
  organization_id: z.string(),
});

export const candidateLinkedResumeSchema = resumeSummarySchema.extend({
  raw_text: z.string().nullable().optional(),
  extracted_json: z
    .record(z.string(), z.unknown())
    .optional()
    .default({}),
});

export const candidateListItemSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  full_name: z.string(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  current_title: z.string().nullable().optional(),
  years_experience: z.number().nullable().optional(),
  skills: z.array(z.string()).optional().default([]),
  summary: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  pipeline_stage: z.string().optional().default("new"),
  parse_status: z.string().nullable().optional(),
  resume_count: z.number().int().optional().default(0),
  latest_resume_id: z.string().nullable().optional(),
  confidence_score: z.number().nullable().optional(),
  prompt_injection_flagged: z.boolean().optional().default(false),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});

export const candidateListResponseSchema = z.object({
  items: z.array(candidateListItemSchema).optional().default([]),
  total: z.number().int().optional().default(0),
  page: z.number().int().optional().default(1),
  page_size: z.number().int().optional().default(20),
  total_pages: z.number().int().optional().default(0),
});

export const candidateDetailResponseSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  full_name: z.string(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  current_title: z.string().nullable().optional(),
  years_experience: z.number().nullable().optional(),
  years_experience_evidence: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  pipeline_stage: z.string().optional().default("new"),
  skills: z.array(z.string()).optional().default([]),
  education: z.array(parsedEducationItemSchema).optional().default([]),
  work_history: z.array(parsedWorkExperienceItemSchema).optional().default([]),
  projects: z.array(parsedProjectItemSchema).optional().default([]),
  certifications: z.array(parsedCertificationItemSchema).optional().default([]),
  linkedin_url: z.string().nullable().optional(),
  github_url: z.string().nullable().optional(),
  portfolio_url: z.string().nullable().optional(),
  field_confidence: z
    .record(z.string(), fieldConfidenceSchema)
    .optional()
    .default({}),
  overall_confidence: z.number().nullable().optional(),
  extraction_notes: z.array(z.string()).optional().default([]),
  uncertainty_notes: z.array(z.string()).optional().default([]),
  evidence_snippets: z.array(z.string()).optional().default([]),
  prompt_injection_flags: z.array(z.string()).optional().default([]),
  resumes: z.array(candidateLinkedResumeSchema).optional().default([]),
  created_by: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});

const optionalHttpUrlSchema = z
  .string()
  .trim()
  .max(500, "URL must be 500 characters or fewer")
  .refine(
    (value) =>
      value === "" ||
      value.toLowerCase().startsWith("http://") ||
      value.toLowerCase().startsWith("https://"),
    "URL must start with http:// or https://"
  )
  .nullable()
  .optional();

export const candidateUpdateInputSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(1, "Candidate name is required")
    .max(160, "Candidate name must be 160 characters or fewer")
    .optional(),
  email: z
    .string()
    .trim()
    .max(255, "Email must be 255 characters or fewer")
    .refine(
      (value) => value === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value),
      "Enter a valid email address"
    )
    .nullable()
    .optional(),
  phone: z
    .string()
    .trim()
    .max(60, "Phone must be 60 characters or fewer")
    .nullable()
    .optional(),
  location: z
    .string()
    .trim()
    .max(160, "Location must be 160 characters or fewer")
    .nullable()
    .optional(),
  current_title: z
    .string()
    .trim()
    .max(160, "Title must be 160 characters or fewer")
    .nullable()
    .optional(),
  years_experience: z
    .number()
    .min(0, "Years of experience cannot be negative")
    .max(80, "Years of experience must be 80 or fewer")
    .nullable()
    .optional(),
  summary: z
    .string()
    .trim()
    .max(5000, "Summary must be 5000 characters or fewer")
    .nullable()
    .optional(),
  pipeline_stage: z.enum(CANDIDATE_PIPELINE_STAGES).optional(),
  skills: z.array(z.string().trim().min(1)).optional(),
  education: z.array(parsedEducationItemSchema).optional(),
  work_history: z.array(parsedWorkExperienceItemSchema).optional(),
  projects: z.array(parsedProjectItemSchema).optional(),
  certifications: z.array(parsedCertificationItemSchema).optional(),
  linkedin_url: optionalHttpUrlSchema,
  github_url: optionalHttpUrlSchema,
  portfolio_url: optionalHttpUrlSchema,
});

export const candidateDeleteResponseSchema = z.object({
  deleted: z.boolean().optional().default(true),
  candidate_id: z.string(),
  organization_id: z.string(),
  deleted_resumes_count: z.number().int().optional().default(0),
});

export type ParsedEducationItem = z.infer<typeof parsedEducationItemSchema>;
export type ParsedWorkExperienceItem = z.infer<
  typeof parsedWorkExperienceItemSchema
>;
export type ParsedProjectItem = z.infer<typeof parsedProjectItemSchema>;
export type ParsedCertificationItem = z.infer<
  typeof parsedCertificationItemSchema
>;
export type FieldConfidence = z.infer<typeof fieldConfidenceSchema>;
export type ParsedResumeData = z.infer<typeof parsedResumeDataSchema>;
export type DuplicateCheckMatch = z.infer<typeof duplicateCheckMatchSchema>;
export type ResumeSummary = z.infer<typeof resumeSummarySchema>;
export type ResumeListResponse = z.infer<typeof resumeListResponseSchema>;
export type ResumeUploadItemResult = z.infer<
  typeof resumeUploadItemResultSchema
>;
export type ResumeUploadResponse = z.infer<typeof resumeUploadResponseSchema>;
export type ResumeSignedUrlResponse = z.infer<
  typeof resumeSignedUrlResponseSchema
>;
export type ResumeDeleteResponse = z.infer<typeof resumeDeleteResponseSchema>;
export type CandidateLinkedResume = z.infer<typeof candidateLinkedResumeSchema>;
export type CandidateListItem = z.infer<typeof candidateListItemSchema>;
export type CandidateListResponse = z.infer<typeof candidateListResponseSchema>;
export type CandidateDetailResponse = z.infer<
  typeof candidateDetailResponseSchema
>;
export type CandidateUpdateInput = z.infer<typeof candidateUpdateInputSchema>;
export type CandidateDeleteResponse = z.infer<
  typeof candidateDeleteResponseSchema
>;
