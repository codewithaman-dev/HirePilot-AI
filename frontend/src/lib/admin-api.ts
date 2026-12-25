import {
  adminAgentLogListResponseSchema,
  adminAiMonitoringResponseSchema,
  adminAuditLogListResponseSchema,
  adminOrgDetailResponseSchema,
  adminOrgItemSchema,
  adminOrgListResponseSchema,
  adminOverviewResponseSchema,
  adminPlatformSettingsResponseSchema,
  adminPlatformSettingsUpdateSchema,
  adminUserDetailResponseSchema,
  adminUserItemSchema,
  adminUserListResponseSchema,
  type AccountStatus,
  type AdminAgentLogListResponse,
  type AdminAiMonitoringResponse,
  type AdminAuditLogListResponse,
  type AdminOrgDetailResponse,
  type AdminOrgItem,
  type AdminOrgListResponse,
  type AdminOverviewResponse,
  type AdminPlatformSettingsResponse,
  type AdminPlatformSettingsUpdateRequest,
  type AdminUserDetailResponse,
  type AdminUserItem,
  type AdminUserListResponse,
  type OrgStatus,
  type WorkspaceRole,
} from "@/lib/admin-types";
import { apiRequest } from "@/lib/api";

export interface AdminRequestOptions {
  accessToken?: string;
  signal?: AbortSignal;
}

export const adminQueryKeys = {
  all: ["admin"] as const,
  overview: () => ["admin", "overview"] as const,
  users: (params: {
    page: number;
    search: string;
    status: string;
    isSuperAdmin: string;
  }) => ["admin", "users", params] as const,
  userDetail: (userId: string) => ["admin", "user", userId] as const,
  organizations: (params: { page: number; search: string; status: string }) =>
    ["admin", "organizations", params] as const,
  orgDetail: (orgId: string) => ["admin", "organization", orgId] as const,
  aiMonitoring: () => ["admin", "ai-monitoring"] as const,
  agentLogs: (params: { page: number; status: string; workflow: string }) =>
    ["admin", "agent-logs", params] as const,
  auditLogs: (params: { page: number; action: string; outcome: string }) =>
    ["admin", "audit-logs", params] as const,
  settings: () => ["admin", "settings"] as const,
};

export function getAdminOverview(
  options: AdminRequestOptions = {}
): Promise<AdminOverviewResponse> {
  return apiRequest("/api/v1/admin/overview", {
    schema: adminOverviewResponseSchema,
    requireAuth: true,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

export function listAdminUsers(
  params: {
    page?: number;
    pageSize?: number;
    search?: string;
    accountStatus?: string;
    isSuperAdmin?: boolean;
  } = {},
  options: AdminRequestOptions = {}
): Promise<AdminUserListResponse> {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("page_size", String(params.pageSize));
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.accountStatus && params.accountStatus !== "all") {
    qs.set("account_status", params.accountStatus);
  }
  if (params.isSuperAdmin !== undefined) {
    qs.set("is_super_admin", String(params.isSuperAdmin));
  }
  const query = qs.toString();
  return apiRequest(query ? `/api/v1/admin/users?${query}` : "/api/v1/admin/users", {
    schema: adminUserListResponseSchema,
    requireAuth: true,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

export function getAdminUserDetail(
  userId: string,
  options: AdminRequestOptions = {}
): Promise<AdminUserDetailResponse> {
  return apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}`, {
    schema: adminUserDetailResponseSchema,
    requireAuth: true,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

export function updateAdminUserStatus(
  userId: string,
  status: AccountStatus,
  reason?: string,
  options: AdminRequestOptions = {}
): Promise<AdminUserItem> {
  return apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}/status`, {
    method: "PATCH",
    body: reason?.trim() ? { status, reason: reason.trim() } : { status },
    schema: adminUserItemSchema,
    requireAuth: true,
    accessToken: options.accessToken,
  });
}

export function updateAdminUserRole(
  userId: string,
  body: { organization_id: string; role: WorkspaceRole },
  options: AdminRequestOptions = {}
): Promise<AdminUserItem> {
  return apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}/role`, {
    method: "PATCH",
    body,
    schema: adminUserItemSchema,
    requireAuth: true,
    accessToken: options.accessToken,
  });
}

export function listAdminOrganizations(
  params: {
    page?: number;
    pageSize?: number;
    search?: string;
    status?: string;
  } = {},
  options: AdminRequestOptions = {}
): Promise<AdminOrgListResponse> {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("page_size", String(params.pageSize));
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.status && params.status !== "all") qs.set("status", params.status);
  const query = qs.toString();
  return apiRequest(
    query ? `/api/v1/admin/organizations?${query}` : "/api/v1/admin/organizations",
    {
      schema: adminOrgListResponseSchema,
      requireAuth: true,
      accessToken: options.accessToken,
      signal: options.signal,
    }
  );
}

export function getAdminOrgDetail(
  orgId: string,
  options: AdminRequestOptions = {}
): Promise<AdminOrgDetailResponse> {
  return apiRequest(`/api/v1/admin/organizations/${encodeURIComponent(orgId)}`, {
    schema: adminOrgDetailResponseSchema,
    requireAuth: true,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

export function updateAdminOrgStatus(
  orgId: string,
  status: OrgStatus,
  reason?: string,
  options: AdminRequestOptions = {}
): Promise<AdminOrgItem> {
  return apiRequest(
    `/api/v1/admin/organizations/${encodeURIComponent(orgId)}/status`,
    {
      method: "PATCH",
      body: reason?.trim() ? { status, reason: reason.trim() } : { status },
      schema: adminOrgItemSchema,
      requireAuth: true,
      accessToken: options.accessToken,
    }
  );
}

export function getAdminAiMonitoring(
  options: AdminRequestOptions = {}
): Promise<AdminAiMonitoringResponse> {
  return apiRequest("/api/v1/admin/ai-monitoring", {
    schema: adminAiMonitoringResponseSchema,
    requireAuth: true,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

export function listAdminAgentLogs(
  params: {
    page?: number;
    pageSize?: number;
    status?: string;
    workflowName?: string;
  } = {},
  options: AdminRequestOptions = {}
): Promise<AdminAgentLogListResponse> {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("page_size", String(params.pageSize));
  if (params.status && params.status !== "all") qs.set("status", params.status);
  if (params.workflowName?.trim()) {
    qs.set("workflow_name", params.workflowName.trim());
  }
  const query = qs.toString();
  return apiRequest(
    query ? `/api/v1/admin/agent-logs?${query}` : "/api/v1/admin/agent-logs",
    {
      schema: adminAgentLogListResponseSchema,
      requireAuth: true,
      accessToken: options.accessToken,
      signal: options.signal,
    }
  );
}

export function listAdminAuditLogs(
  params: {
    page?: number;
    pageSize?: number;
    action?: string;
    outcome?: string;
  } = {},
  options: AdminRequestOptions = {}
): Promise<AdminAuditLogListResponse> {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("page_size", String(params.pageSize));
  if (params.action?.trim()) qs.set("action", params.action.trim());
  if (params.outcome && params.outcome !== "all") {
    qs.set("outcome", params.outcome);
  }
  const query = qs.toString();
  return apiRequest(
    query ? `/api/v1/admin/audit-logs?${query}` : "/api/v1/admin/audit-logs",
    {
      schema: adminAuditLogListResponseSchema,
      requireAuth: true,
      accessToken: options.accessToken,
      signal: options.signal,
    }
  );
}

export function getAdminSettings(
  options: AdminRequestOptions = {}
): Promise<AdminPlatformSettingsResponse> {
  return apiRequest("/api/v1/admin/settings", {
    schema: adminPlatformSettingsResponseSchema,
    requireAuth: true,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

export function updateAdminSettings(
  body: AdminPlatformSettingsUpdateRequest,
  options: AdminRequestOptions = {}
): Promise<AdminPlatformSettingsResponse> {
  const validated = adminPlatformSettingsUpdateSchema.parse(body);
  return apiRequest("/api/v1/admin/settings", {
    method: "PATCH",
    body: validated,
    schema: adminPlatformSettingsResponseSchema,
    requireAuth: true,
    accessToken: options.accessToken,
  });
}

export function formatTokenCount(count: number | null | undefined): string {
  if (typeof count !== "number" || !Number.isFinite(count)) {
    return "Unavailable";
  }
  return count.toLocaleString("en-US");
}
