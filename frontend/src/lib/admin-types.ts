import { z } from "zod";

export const ACCOUNT_STATUSES = ["active", "suspended"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const ORG_STATUSES = ["active", "suspended"] as const;
export type OrgStatus = (typeof ORG_STATUSES)[number];

export const WORKSPACE_ROLES = [
  "owner",
  "admin",
  "recruiter",
  "hiring_manager",
  "viewer",
] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const AUDIT_OUTCOMES = ["success", "failure", "denied"] as const;
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];

export const adminTrendPointSchema = z.object({
  date: z.string(),
  count: z.number().int().min(0).default(0),
});
export type AdminTrendPoint = z.infer<typeof adminTrendPointSchema>;

export const adminAuditLogItemSchema = z.object({
  id: z.string(),
  scope: z.enum(["platform", "organization"]).default("platform"),
  organization_id: z.string().nullable().optional(),
  actor_id: z.string().nullable().optional(),
  actor_email: z.string().nullable().optional(),
  action: z.string(),
  target_type: z.string().default("platform"),
  target_id: z.string().nullable().optional(),
  outcome: z.enum(AUDIT_OUTCOMES).default("success"),
  details: z.record(z.string(), z.unknown()).default({}),
  created_at: z.string().nullable().optional(),
});
export type AdminAuditLogItem = z.infer<typeof adminAuditLogItemSchema>;

export const adminAuditLogListResponseSchema = z.object({
  items: z.array(adminAuditLogItemSchema).default([]),
  total: z.number().int().min(0).default(0),
  page: z.number().int().min(1).default(1),
  page_size: z.number().int().min(1).default(20),
});
export type AdminAuditLogListResponse = z.infer<
  typeof adminAuditLogListResponseSchema
>;

export const adminOverviewResponseSchema = z.object({
  total_users: z.number().int().min(0).default(0),
  total_organizations: z.number().int().min(0).default(0),
  active_organizations: z.number().int().min(0).default(0),
  total_candidates: z.number().int().min(0).default(0),
  total_resumes: z.number().int().min(0).default(0),
  total_jobs: z.number().int().min(0).default(0),
  total_agent_runs: z.number().int().min(0).default(0),
  total_interviews: z.number().int().min(0).default(0),
  pending_approvals: z.number().int().min(0).default(0),
  avg_eval_pass_rate: z.number().nullable().default(null),
  user_growth: z.array(adminTrendPointSchema).default([]),
  org_growth: z.array(adminTrendPointSchema).default([]),
  agent_usage: z.array(adminTrendPointSchema).default([]),
  platform_activity: z.array(adminTrendPointSchema).default([]),
  recent_activity: z.array(adminAuditLogItemSchema).default([]),
});
export type AdminOverviewResponse = z.infer<typeof adminOverviewResponseSchema>;

export const adminUserMembershipSchema = z.object({
  organization_id: z.string(),
  organization_name: z.string().nullable().optional(),
  role: z.string(),
  status: z.string().default("active"),
  created_at: z.string().nullable().optional(),
});
export type AdminUserMembership = z.infer<typeof adminUserMembershipSchema>;

export const adminUserItemSchema = z.object({
  id: z.string(),
  email: z.string().nullable().optional(),
  full_name: z.string().nullable().optional(),
  is_super_admin: z.boolean().default(false),
  account_status: z.enum(ACCOUNT_STATUSES).default("active"),
  onboarding_completed: z.boolean().default(false),
  organization_count: z.number().int().min(0).default(0),
  memberships: z.array(adminUserMembershipSchema).default([]),
  created_at: z.string().nullable().optional(),
  last_active_at: z.string().nullable().optional(),
});
export type AdminUserItem = z.infer<typeof adminUserItemSchema>;

export const adminUserDetailResponseSchema = adminUserItemSchema.extend({
  role_in_organization: z.string().nullable().optional(),
  default_organization_id: z.string().nullable().optional(),
  recent_audit: z.array(adminAuditLogItemSchema).default([]),
});
export type AdminUserDetailResponse = z.infer<
  typeof adminUserDetailResponseSchema
>;

export const adminUserListResponseSchema = z.object({
  items: z.array(adminUserItemSchema).default([]),
  total: z.number().int().min(0).default(0),
  page: z.number().int().min(1).default(1),
  page_size: z.number().int().min(1).default(20),
});
export type AdminUserListResponse = z.infer<typeof adminUserListResponseSchema>;

export const adminOrgItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  organization_type: z.string().nullable().optional(),
  team_size: z.string().nullable().optional(),
  status: z.enum(ORG_STATUSES).default("active"),
  member_count: z.number().int().min(0).default(0),
  candidate_count: z.number().int().min(0).default(0),
  resume_count: z.number().int().min(0).default(0),
  job_count: z.number().int().min(0).default(0),
  agent_run_count: z.number().int().min(0).default(0),
  created_at: z.string().nullable().optional(),
});
export type AdminOrgItem = z.infer<typeof adminOrgItemSchema>;

export const adminOrgMemberSummarySchema = z.object({
  user_id: z.string(),
  email: z.string().nullable().optional(),
  full_name: z.string().nullable().optional(),
  role: z.string(),
  status: z.string().default("active"),
  created_at: z.string().nullable().optional(),
});

export const adminOrgCandidateSummarySchema = z.object({
  id: z.string(),
  full_name: z.string(),
  current_title: z.string().nullable().optional(),
  pipeline_stage: z.string().default("new"),
  created_at: z.string().nullable().optional(),
});

export const adminOrgJobSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.string().default("draft"),
  department: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
});

export const adminOrgDetailResponseSchema = adminOrgItemSchema.extend({
  members: z.array(adminOrgMemberSummarySchema).default([]),
  candidates: z.array(adminOrgCandidateSummarySchema).default([]),
  jobs: z.array(adminOrgJobSummarySchema).default([]),
});
export type AdminOrgDetailResponse = z.infer<
  typeof adminOrgDetailResponseSchema
>;

export const adminOrgListResponseSchema = z.object({
  items: z.array(adminOrgItemSchema).default([]),
  total: z.number().int().min(0).default(0),
  page: z.number().int().min(1).default(1),
  page_size: z.number().int().min(1).default(20),
});
export type AdminOrgListResponse = z.infer<typeof adminOrgListResponseSchema>;

export const adminToolCallItemSchema = z.object({
  id: z.string(),
  tool_name: z.string(),
  status: z.string(),
  requires_approval: z.boolean().default(false),
  approval_request_id: z.string().nullable().optional(),
  duration_ms: z.number().nullable().optional(),
  tool_input: z.record(z.string(), z.unknown()).default({}),
  tool_output: z.record(z.string(), z.unknown()).default({}),
  created_at: z.string().nullable().optional(),
});

export const adminAgentRunItemSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  user_id: z.string().nullable().optional(),
  workflow_name: z.string(),
  status: z.string(),
  input_summary: z.string().nullable().optional(),
  output_summary: z.string().nullable().optional(),
  latency_ms: z.number().nullable().optional(),
  token_usage: z.record(z.string(), z.unknown()).default({}),
  estimated_cost_usd: z.number().nullable().optional(),
  error_message: z.string().nullable().optional(),
  tool_calls: z.array(adminToolCallItemSchema).default([]),
  created_at: z.string().nullable().optional(),
});
export type AdminAgentRunItem = z.infer<typeof adminAgentRunItemSchema>;

export const adminToolFrequencyItemSchema = z.object({
  tool_name: z.string(),
  count: z.number().int().min(0).default(0),
  failed_count: z.number().int().min(0).default(0),
});

export const adminErrorBucketItemSchema = z.object({
  category: z.string(),
  count: z.number().int().min(0).default(0),
});

export const adminAiMonitoringResponseSchema = z.object({
  total_runs: z.number().int().min(0).default(0),
  completed_runs: z.number().int().min(0).default(0),
  failed_runs: z.number().int().min(0).default(0),
  avg_latency_ms: z.number().nullable().default(null),
  total_input_tokens: z.number().int().nullable().default(null),
  total_output_tokens: z.number().int().nullable().default(null),
  total_estimated_cost_usd: z.number().nullable().default(null),
  telemetry_available: z.boolean().default(false),
  top_tools: z.array(adminToolFrequencyItemSchema).default([]),
  error_breakdown: z.array(adminErrorBucketItemSchema).default([]),
  recent_runs: z.array(adminAgentRunItemSchema).default([]),
});
export type AdminAiMonitoringResponse = z.infer<
  typeof adminAiMonitoringResponseSchema
>;

export const adminAgentLogListResponseSchema = z.object({
  items: z.array(adminAgentRunItemSchema).default([]),
  total: z.number().int().min(0).default(0),
  page: z.number().int().min(1).default(1),
  page_size: z.number().int().min(1).default(20),
  telemetry_available: z.boolean().default(false),
});
export type AdminAgentLogListResponse = z.infer<
  typeof adminAgentLogListResponseSchema
>;

export const adminPlatformSettingsResponseSchema = z.object({
  platform_name: z.string().default("HirePilot AI"),
  branding_subtitle: z.string().default("Talent Operations"),
  maintenance_mode: z.boolean().default(false),
  feature_flags: z.record(z.string(), z.boolean()).default({}),
  integrations: z.record(z.string(), z.boolean()).default({}),
  updated_by: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});
export type AdminPlatformSettingsResponse = z.infer<
  typeof adminPlatformSettingsResponseSchema
>;

export const adminPlatformSettingsUpdateSchema = z
  .object({
    platform_name: z.string().trim().min(2).max(80).optional(),
    branding_subtitle: z.string().trim().min(2).max(80).optional(),
    maintenance_mode: z.boolean().optional(),
    feature_flags: z.record(z.string(), z.boolean()).optional(),
  })
  .strict();
export type AdminPlatformSettingsUpdateRequest = z.infer<
  typeof adminPlatformSettingsUpdateSchema
>;
