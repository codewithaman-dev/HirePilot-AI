import { z } from "zod";

export const ORGANIZATION_TYPES = [
  "Startup",
  "Mid-Market / Enterprise",
  "Staffing & Recruiting Agency",
  "Executive Search",
  "Nonprofit / Public Sector",
  "Other",
] as const;

export const TEAM_SIZES = [
  "1-10",
  "11-50",
  "51-200",
  "201-1000",
  "1000+",
] as const;

export const ORGANIZATION_ROLES = [
  "Founder / Executive",
  "Head of Talent",
  "Lead Recruiter",
  "Hiring Manager",
  "Talent Operations",
] as const;

export const DASHBOARD_DATE_RANGES = ["7d", "30d", "90d", "all"] as const;
export type DashboardDateRange = (typeof DASHBOARD_DATE_RANGES)[number];

export const MEMBER_ROLES = [
  "owner",
  "admin",
  "recruiter",
  "hiring_manager",
  "viewer",
] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const PIPELINE_STAGES = [
  "new",
  "parsed",
  "matched",
  "interviewing",
  "offer",
  "hired",
  "rejected",
] as const;

export const dependencyStatusSchema = z.object({
  configured: z.boolean(),
  reachable: z.boolean(),
  status: z.enum(["ready", "degraded", "unconfigured"]),
});

export const healthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  service: z.string(),
  version: z.string(),
  environment: z.string(),
  timestamp: z.string(),
  dependencies: z.record(z.string(), dependencyStatusSchema).default({}),
});

export const databaseHealthResponseSchema = z.object({
  status: z.enum(["connected", "not_configured", "unreachable"]),
  configured: z.boolean(),
  reachable: z.boolean(),
  latency_ms: z.number().nullable().optional(),
  detail: z.string(),
  checked_at: z.string(),
});

export const organizationInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  organization_type: z.string().nullable().optional(),
  team_size: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
});

export const authMeResponseSchema = z.object({
  user_id: z.string(),
  email: z.string().nullable().optional(),
  full_name: z.string().nullable().optional(),
  role: z.string(),
  role_in_organization: z.string().nullable().optional(),
  onboarding_completed: z.boolean().optional().default(false),
  permissions: z.record(z.string(), z.array(z.string())).optional().default({}),
  organization_id: z.string(),
  organization: organizationInfoSchema.nullable().optional(),
  is_super_admin: z.boolean().optional().default(false),
  account_status: z.string().optional().default("active"),
});

export const bootstrapOrganizationResponseSchema = z.object({
  organization: organizationInfoSchema,
  user_id: z.string(),
  role: z.string(),
  already_existed: z.boolean(),
  onboarding_completed: z.boolean().optional().default(true),
  role_in_organization: z.string().nullable().optional(),
});

export const auditLogItemSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  actor_id: z.string().nullable().optional(),
  actor_type: z.string(),
  action: z.string(),
  entity_type: z.string(),
  entity_id: z.string().nullable().optional(),
  details: z.record(z.string(), z.unknown()).default({}),
  created_at: z.string(),
});

export const auditLogListResponseSchema = z.object({
  items: z.array(auditLogItemSchema).default([]),
  total: z.number().int().default(0),
  page: z.number().int().default(1),
  page_size: z.number().int().default(20),
  has_more: z.boolean().default(false),
});

export const dashboardCountsSchema = z.object({
  candidates: z.number().int().default(0),
  resumes: z.number().int().default(0),
  candidates_processed: z.number().int().optional().default(0),
  active_jobs: z.number().int().default(0),
  avg_match_score: z.number().nullable().optional().default(null),
  pending_approvals: z.number().int().default(0),
  upcoming_interviews: z.number().int().default(0),
});

export const pipelineBreakdownItemSchema = z.object({
  stage: z.string(),
  count: z.number().int().default(0),
});

export const matchDistributionItemSchema = z
  .object({
    bucket: z.string().optional(),
    range: z.string().optional(),
    label: z.string().optional(),
    count: z.number().int().default(0),
  })
  .transform((item) => ({
    bucket: item.bucket ?? item.range ?? item.label ?? "unknown",
    count: item.count,
  }));

export const activitySeriesPointSchema = z.object({
  date: z.string(),
  candidates: z.number().int().default(0),
  matches: z.number().int().default(0),
  agent_runs: z.number().int().default(0),
});

export const recentCandidateSummarySchema = z.object({
  id: z.string(),
  full_name: z.string(),
  current_title: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  pipeline_stage: z.string().optional().default("new"),
  created_at: z.string(),
});

export const recentJobMatchSummarySchema = z.object({
  id: z.string(),
  candidate_id: z.string(),
  job_id: z.string(),
  candidate_name: z.string().nullable().optional(),
  job_title: z.string().nullable().optional(),
  overall_score: z.number(),
  model_version: z.string().nullable().optional(),
  created_at: z.string(),
});

export const agentRunSummarySchema = z.object({
  id: z.string(),
  workflow_name: z.string(),
  status: z.string(),
  output_summary: z.string().nullable().optional(),
  latency_ms: z.number().int().nullable().optional(),
  created_at: z.string(),
});

export const pendingApprovalSummarySchema = z.object({
  id: z.string(),
  action_type: z.string(),
  target_entity_type: z.string().nullable().optional(),
  target_entity_id: z.string().nullable().optional(),
  rationale: z.string().nullable().optional(),
  status: z.string(),
  created_at: z.string(),
});

export const upcomingInterviewSummarySchema = z.object({
  id: z.string(),
  candidate_id: z.string().nullable().optional(),
  job_id: z.string().nullable().optional(),
  candidate_name: z.string().nullable().optional(),
  job_title: z.string().nullable().optional(),
  scheduled_start: z.string().nullable().optional(),
  interview_type: z.string().nullable().optional(),
  status: z.string(),
});

const rawPipelineBreakdownSchema = z
  .union([
    z.array(pipelineBreakdownItemSchema),
    z.record(z.string(), z.number().int()),
  ])
  .optional()
  .default([])
  .transform((value) => {
    if (Array.isArray(value)) {
      return value;
    }
    return Object.entries(value).map(([stage, count]) => ({ stage, count }));
  });

const rawMatchDistributionSchema = z
  .union([
    z.array(matchDistributionItemSchema),
    z.record(z.string(), z.number().int()),
  ])
  .optional()
  .default([])
  .transform((value) => {
    if (Array.isArray(value)) {
      return value;
    }
    return Object.entries(value).map(([bucket, count]) => ({ bucket, count }));
  });

export const dashboardOverviewResponseSchema = z.object({
  organization_id: z.string(),
  date_range: z.enum(DASHBOARD_DATE_RANGES).optional().default("30d"),
  counts: dashboardCountsSchema,
  pipeline_breakdown: rawPipelineBreakdownSchema,
  match_distribution: rawMatchDistributionSchema,
  activity_series: z.array(activitySeriesPointSchema).optional().default([]),
  recent_candidates: z.array(recentCandidateSummarySchema).optional().default([]),
  recent_job_matches: z
    .array(recentJobMatchSummarySchema)
    .optional()
    .default([]),
  pending_approvals: z.array(pendingApprovalSummarySchema).default([]),
  upcoming_interviews: z.array(upcomingInterviewSummarySchema).default([]),
  recent_agent_runs: z.array(agentRunSummarySchema).default([]),
  recent_audit_logs: z.array(auditLogItemSchema).default([]),
});

export const teamMemberSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  organization_id: z.string().optional(),
  email: z.string().nullable().optional(),
  full_name: z.string().nullable().optional(),
  role: z.string(),
  role_in_organization: z.string().nullable().optional(),
  status: z.string().optional().default("active"),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});

export const teamListResponseSchema = z.object({
  organization_id: z.string().optional(),
  members: z.array(teamMemberSchema).default([]),
  total: z.number().int().default(0),
});

export const profileSettingsResponseSchema = z.object({
  id: z.string(),
  email: z.string().nullable().optional(),
  full_name: z.string().nullable().optional(),
  role_in_organization: z.string().nullable().optional(),
  onboarding_completed: z.boolean().optional().default(true),
  updated_at: z.string().nullable().optional(),
});

export const organizationSettingsResponseSchema = organizationInfoSchema;

export const teamMemberDeleteResponseSchema = z.object({
  deleted: z.boolean(),
  member_id: z.string(),
  organization_id: z.string().optional(),
});

export const loginFormSchema = z.object({
  email: z.string().trim().email("Enter a valid work email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const signupFormSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(120, "Full name is too long"),
    email: z.string().trim().email("Enter a valid work email address"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(72, "Password must be at most 72 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const forgotPasswordFormSchema = z.object({
  email: z.string().trim().email("Enter a valid work email address"),
});

export const resetPasswordFormSchema = z
  .object({
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(72, "Password must be at most 72 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const onboardingFormSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120, "Full name must be 120 characters or fewer"),
  organizationName: z
    .string()
    .trim()
    .min(2, "Organization name must be at least 2 characters")
    .max(80, "Organization name must be 80 characters or fewer"),
  organizationType: z.enum(ORGANIZATION_TYPES, {
    error: "Select an organization type",
  }),
  roleInOrganization: z
    .string()
    .trim()
    .min(2, "Select your role in the organization")
    .max(80, "Role must be 80 characters or fewer"),
  teamSize: z.enum(TEAM_SIZES, {
    error: "Select your team size",
  }),
  slug: z
    .string()
    .trim()
    .max(60, "Slug must be 60 characters or fewer")
    .regex(
      /^[a-z0-9-]*$/,
      "Slug may only contain lowercase letters, numbers, and hyphens"
    )
    .optional(),
});

export const profileSettingsFormSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120, "Full name must be 120 characters or fewer"),
  roleInOrganization: z
    .string()
    .trim()
    .min(2, "Role in organization must be at least 2 characters")
    .max(80, "Role must be 80 characters or fewer"),
});

export const organizationSettingsFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Organization name must be at least 2 characters")
    .max(80, "Organization name must be 80 characters or fewer"),
  organizationType: z.enum(ORGANIZATION_TYPES, {
    error: "Select an organization type",
  }),
  teamSize: z.enum(TEAM_SIZES, {
    error: "Select your team size",
  }),
});

export type DependencyStatus = z.infer<typeof dependencyStatusSchema>;
export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type DatabaseHealthResponse = z.infer<
  typeof databaseHealthResponseSchema
>;
export type OrganizationInfo = z.infer<typeof organizationInfoSchema>;
export type AuthMeResponse = z.infer<typeof authMeResponseSchema>;
export type BootstrapOrganizationResponse = z.infer<
  typeof bootstrapOrganizationResponseSchema
>;
export type AuditLogItem = z.infer<typeof auditLogItemSchema>;
export type AuditLogListResponse = z.infer<typeof auditLogListResponseSchema>;
export type DashboardCounts = z.infer<typeof dashboardCountsSchema>;
export type PipelineBreakdownItem = z.infer<typeof pipelineBreakdownItemSchema>;
export type MatchDistributionItem = z.infer<typeof matchDistributionItemSchema>;
export type ActivitySeriesPoint = z.infer<typeof activitySeriesPointSchema>;
export type RecentCandidateSummary = z.infer<typeof recentCandidateSummarySchema>;
export type RecentJobMatchSummary = z.infer<typeof recentJobMatchSummarySchema>;
export type AgentRunSummary = z.infer<typeof agentRunSummarySchema>;
export type PendingApprovalSummary = z.infer<
  typeof pendingApprovalSummarySchema
>;
export type UpcomingInterviewSummary = z.infer<
  typeof upcomingInterviewSummarySchema
>;
export type DashboardOverviewResponse = z.infer<
  typeof dashboardOverviewResponseSchema
>;
export type TeamMember = z.infer<typeof teamMemberSchema>;
export type TeamListResponse = z.infer<typeof teamListResponseSchema>;
export type ProfileSettingsResponse = z.infer<
  typeof profileSettingsResponseSchema
>;
export type OrganizationSettingsResponse = z.infer<
  typeof organizationSettingsResponseSchema
>;
export type TeamMemberDeleteResponse = z.infer<
  typeof teamMemberDeleteResponseSchema
>;
export type LoginFormValues = z.infer<typeof loginFormSchema>;
export type SignupFormValues = z.infer<typeof signupFormSchema>;
export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordFormSchema>;
export type ResetPasswordFormValues = z.infer<typeof resetPasswordFormSchema>;
export type OnboardingFormValues = z.infer<typeof onboardingFormSchema>;
export type ProfileSettingsFormValues = z.infer<
  typeof profileSettingsFormSchema
>;
export type OrganizationSettingsFormValues = z.infer<
  typeof organizationSettingsFormSchema
>;
