import { z } from "zod";

export const APPROVAL_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "executed",
  "cancelled",
  "expired",
  "failed",
] as const;

export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const APPROVAL_ACTION_TYPES = [
  "schedule_interview",
  "update_candidate_stage",
  "draft_outreach",
  "create_interview",
  "send_email",
  "check_calendar",
] as const;

export type ApprovalActionType = (typeof APPROVAL_ACTION_TYPES)[number];

export const approvalAuditEntrySchema = z.object({
  id: z.string().optional(),
  action: z.string(),
  actor_id: z.string().nullable().optional(),
  actor_type: z.string().nullable().optional(),
  actor_name: z.string().nullable().optional(),
  actor_email: z.string().nullable().optional(),
  entity_type: z.string().nullable().optional(),
  entity_id: z.string().nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).default({}),
  details: z.record(z.string(), z.unknown()).optional(),
  created_at: z.string().nullable().optional(),
});

export type ApprovalAuditEntry = z.infer<typeof approvalAuditEntrySchema>;

export const approvalRequestItemSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  action_type: z.string(),
  target_entity_type: z.string(),
  target_entity_id: z.string().nullable().optional(),
  target_label: z.string().nullable().optional(),
  job_id: z.string().nullable().optional(),
  job_title: z.string().nullable().optional(),
  recipient: z.string().nullable().optional(),
  proposed_start: z.string().nullable().optional(),
  proposed_end: z.string().nullable().optional(),
  timezone: z.string().nullable().optional(),
  expires_at: z.string().nullable().optional(),
  payload_hash: z.string().nullable().optional(),
  payload: z.record(z.string(), z.unknown()).default({}),
  rationale: z.string().nullable().optional(),
  status: z.enum(APPROVAL_STATUSES),
  requested_by: z.string().nullable().optional(),
  requester_name: z.string().nullable().optional(),
  reviewed_by: z.string().nullable().optional(),
  reviewer_name: z.string().nullable().optional(),
  reviewed_at: z.string().nullable().optional(),
  review_notes: z.string().nullable().optional(),
  rejection_reason: z.string().nullable().optional(),
  execution_result: z.record(z.string(), z.unknown()).default({}),
  execution_error: z.string().nullable().optional(),
  executed_at: z.string().nullable().optional(),
  is_mock_provider: z.boolean().optional(),
  provider: z.string().nullable().optional(),
  audit_history: z.array(approvalAuditEntrySchema).default([]),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});

export type ApprovalRequestItem = z.infer<typeof approvalRequestItemSchema>;

export const approvalDetailResponseSchema = z
  .union([
    z.object({
      approval: approvalRequestItemSchema,
      audit_history: z.array(approvalAuditEntrySchema).default([]),
    }),
    approvalRequestItemSchema,
  ])
  .transform((value) => {
    if ("approval" in value) {
      return {
        ...value.approval,
        audit_history:
          value.audit_history.length > 0
            ? value.audit_history
            : value.approval.audit_history,
      };
    }
    return value;
  });

export const approvalListResponseSchema = z.object({
  items: z.array(approvalRequestItemSchema).default([]),
  total: z.number().int().min(0).default(0),
  page: z.number().int().min(1).default(1),
  page_size: z.number().int().min(1).default(20),
});

export type ApprovalListResponse = z.infer<typeof approvalListResponseSchema>;

export const INTERVIEW_STATUSES = [
  "scheduled",
  "completed",
  "cancelled",
  "rescheduled",
  "no_show",
] as const;

export type InterviewStatus = (typeof INTERVIEW_STATUSES)[number];

export const INTERVIEW_TYPES = [
  "video",
  "phone",
  "technical",
  "panel",
  "onsite",
] as const;

export type InterviewType = (typeof INTERVIEW_TYPES)[number];

export const interviewConflictItemSchema = z.object({
  id: z.string(),
  candidate_id: z.string().nullable().optional(),
  candidate_name: z.string().nullable().optional(),
  job_title: z.string().nullable().optional(),
  scheduled_start: z.string(),
  scheduled_end: z.string(),
  status: z.string().optional(),
  interview_type: z.string().nullable().optional(),
  interviewer_email: z.string().nullable().optional(),
});

export type InterviewConflictItem = z.infer<typeof interviewConflictItemSchema>;

export const interviewConflictCheckResponseSchema = z.object({
  has_conflicts: z.boolean().default(false),
  conflicts: z.array(interviewConflictItemSchema).default([]),
});

export type InterviewConflictCheckResponse = z.infer<
  typeof interviewConflictCheckResponseSchema
>;

export const interviewEventItemSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  candidate_id: z.string(),
  candidate_name: z.string().nullable().optional(),
  job_id: z.string().nullable().optional(),
  job_title: z.string().nullable().optional(),
  approval_request_id: z.string().nullable().optional(),
  scheduled_start: z.string(),
  scheduled_end: z.string(),
  timezone: z.string().default("UTC"),
  interview_type: z.string().default("video"),
  interviewer_name: z.string().nullable().optional(),
  interviewer_email: z.string().nullable().optional(),
  meeting_link: z.string().nullable().optional(),
  calendar_provider: z.string().default("demo_calendar"),
  external_event_id: z.string().nullable().optional(),
  external_event_url: z.string().nullable().optional(),
  is_demo_event: z.boolean().default(true),
  status: z.enum(INTERVIEW_STATUSES),
  notes: z.string().nullable().optional(),
  conflicts: z.array(interviewConflictItemSchema).optional(),
  created_by: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});

export type InterviewEventItem = z.infer<typeof interviewEventItemSchema>;

export const interviewListResponseSchema = z.object({
  items: z.array(interviewEventItemSchema).default([]),
  total: z.number().int().min(0).default(0),
  page: z.number().int().min(1).default(1),
  page_size: z.number().int().min(1).default(20),
});

export type InterviewListResponse = z.infer<typeof interviewListResponseSchema>;

export const interviewDeleteResponseSchema = z.object({
  deleted: z.boolean().default(true),
  id: z.string(),
});

export const evaluationRunItemSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  suite_name: z.string(),
  model_name: z.string(),
  metrics: z.record(z.string(), z.unknown()).default({}),
  pass_rate: z.number().nullable().optional(),
  total_cases: z.number().int().min(0).default(0),
  passed_cases: z.number().int().min(0).default(0),
  created_by: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
});

export type EvaluationRunItem = z.infer<typeof evaluationRunItemSchema>;

export const evaluationCaseItemSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  evaluation_run_id: z.string(),
  case_name: z.string(),
  input_payload: z.record(z.string(), z.unknown()).default({}),
  expected_output: z.record(z.string(), z.unknown()).default({}),
  actual_output: z.record(z.string(), z.unknown()).default({}),
  score: z.number().nullable().optional(),
  passed: z.boolean().default(false),
  notes: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
});

export type EvaluationCaseItem = z.infer<typeof evaluationCaseItemSchema>;

export const evaluationRunListResponseSchema = z.object({
  items: z.array(evaluationRunItemSchema).default([]),
  total: z.number().int().min(0).default(0),
  page: z.number().int().min(1).default(1),
  page_size: z.number().int().min(1).default(20),
});

export type EvaluationRunListResponse = z.infer<
  typeof evaluationRunListResponseSchema
>;

export const evaluationRunDetailResponseSchema = z.object({
  run: evaluationRunItemSchema,
  cases: z.array(evaluationCaseItemSchema).default([]),
});

export type EvaluationRunDetailResponse = z.infer<
  typeof evaluationRunDetailResponseSchema
>;
