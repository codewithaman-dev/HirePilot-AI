import { z, type ZodType } from "zod";

import { env } from "@/lib/env";
import {
  auditLogListResponseSchema,
  authMeResponseSchema,
  bootstrapOrganizationResponseSchema,
  dashboardOverviewResponseSchema,
  databaseHealthResponseSchema,
  healthResponseSchema,
  organizationSettingsResponseSchema,
  profileSettingsResponseSchema,
  teamListResponseSchema,
  teamMemberDeleteResponseSchema,
  teamMemberSchema,
  type AuditLogListResponse,
  type AuthMeResponse,
  type BootstrapOrganizationResponse,
  type DashboardDateRange,
  type DashboardOverviewResponse,
  type DatabaseHealthResponse,
  type HealthResponse,
  type OrganizationSettingsResponse,
  type ProfileSettingsResponse,
  type TeamListResponse,
  type TeamMember,
  type TeamMemberDeleteResponse,
} from "@/lib/schemas";
import { createClient } from "@/lib/supabase/client";

export const dashboardCountsResponseSchema = z.object({
  organization_id: z.string(),
  pending_approvals: z.number().int().default(0),
  upcoming_interviews: z.number().int().default(0),
  active_jobs: z.number().int().default(0),
  candidates: z.number().int().default(0),
});

export type DashboardCountsResponse = z.infer<
  typeof dashboardCountsResponseSchema
>;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly details?: unknown;

  constructor(options: {
    message: string;
    status: number;
    code: string;
    requestId?: string;
    details?: unknown;
  }) {
    super(options.message);
    this.name = "ApiError";
    this.status = options.status;
    this.code = options.code;
    this.requestId = options.requestId;
    this.details = options.details;
  }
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

/**
 * Builds a structured ApiError from FastAPI error envelopes, plain string
 * `detail`, or object `detail` payloads (e.g. `{message, conflicts}`).
 */
export function buildApiErrorFromPayload(
  payload: unknown,
  status: number,
  responseRequestId?: string
): ApiError {
  const parsedErr = backendErrorEnvelopeSchema.safeParse(payload);
  const errObj = parsedErr.success ? parsedErr.data.error : undefined;
  const rawDetail = parsedErr.success ? parsedErr.data.detail : undefined;

  const detailMsg =
    typeof rawDetail === "string"
      ? rawDetail
      : rawDetail &&
          typeof rawDetail === "object" &&
          "message" in rawDetail &&
          typeof (rawDetail as { message?: unknown }).message === "string"
        ? (rawDetail as { message: string }).message
        : undefined;

  const message =
    errObj?.message || detailMsg || `Request failed with status ${status}`;

  return new ApiError({
    status,
    code: errObj?.code ?? `http_${status}`,
    message,
    requestId: errObj?.request_id ?? responseRequestId,
    details: errObj?.details ?? rawDetail,
  });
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

export interface RequestOptions<T> {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  schema: ZodType<T>;
  requireAuth?: boolean;
  accessToken?: string;
  organizationId?: string;
  signal?: AbortSignal;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions<T>
): Promise<T> {
  const {
    method = "GET",
    body,
    schema,
    requireAuth = true,
    accessToken,
    organizationId,
    signal,
  } = options;

  const headers = new Headers();
  headers.set("Accept", "application/json");
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (organizationId) {
    headers.set("X-Organization-Id", organizationId);
  }

  if (requireAuth) {
    const token = await resolveAccessToken(accessToken);
    if (!token) {
      throw new ApiError({
        status: 401,
        code: "unauthenticated",
        message: "Sign in to access this organization resource.",
      });
    }
    headers.set("Authorization", `Bearer ${token}`);
  }

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${env.apiUrl}${normalizedPath}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (error) {
    throw new ApiError({
      status: 0,
      code: "network_error",
      message:
        error instanceof Error
          ? `Unable to reach HirePilot API (${error.message})`
          : "Unable to reach HirePilot API.",
    });
  }

  const responseRequestId = response.headers.get("X-Request-ID") ?? undefined;

  let payload: unknown = null;
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  } else {
    const text = await response.text().catch(() => "");
    payload = text ? { detail: text } : null;
  }

  if (!response.ok) {
    throw buildApiErrorFromPayload(payload, response.status, responseRequestId);
  }

  const validated = schema.safeParse(payload);
  if (!validated.success) {
    throw new ApiError({
      status: response.status,
      code: "invalid_response_schema",
      message: "Received an unexpected response format from HirePilot API.",
      requestId: responseRequestId,
      details: validated.error.flatten(),
    });
  }

  return validated.data;
}

export interface BootstrapOrganizationPayload {
  organization_name: string;
  full_name?: string;
  organization_type?: string;
  role_in_organization?: string;
  team_size?: string;
  slug?: string;
}

export interface UpdateProfileSettingsPayload {
  full_name?: string;
  role_in_organization?: string;
}

export interface UpdateOrganizationSettingsPayload {
  name?: string;
  organization_type?: string;
  team_size?: string;
}

export interface UpdateTeamMemberPayload {
  role?: string;
  status?: string;
}

export interface AuditLogsQueryParams {
  page?: number;
  page_size?: number;
  action?: string;
  entity_type?: string;
}

export const apiClient = {
  getHealth(signal?: AbortSignal): Promise<HealthResponse> {
    return apiRequest("/health", {
      schema: healthResponseSchema,
      requireAuth: false,
      signal,
    });
  },

  getDatabaseHealth(signal?: AbortSignal): Promise<DatabaseHealthResponse> {
    return apiRequest("/api/v1/health/db", {
      schema: databaseHealthResponseSchema,
      requireAuth: false,
      signal,
    });
  },

  getMe(accessToken?: string, signal?: AbortSignal): Promise<AuthMeResponse> {
    return apiRequest("/api/v1/auth/me", {
      schema: authMeResponseSchema,
      requireAuth: true,
      accessToken,
      signal,
    });
  },

  bootstrapOrganization(
    payload: BootstrapOrganizationPayload,
    accessToken?: string
  ): Promise<BootstrapOrganizationResponse> {
    return apiRequest("/api/v1/auth/bootstrap-organization", {
      method: "POST",
      body: payload,
      schema: bootstrapOrganizationResponseSchema,
      requireAuth: true,
      accessToken,
    });
  },

  getDashboardCounts(options?: {
    accessToken?: string;
    signal?: AbortSignal;
  }): Promise<DashboardCountsResponse> {
    return apiRequest("/api/v1/dashboard/counts", {
      schema: dashboardCountsResponseSchema,
      requireAuth: true,
      accessToken: options?.accessToken,
      signal: options?.signal,
    });
  },

  getDashboardOverview(
    options?: {
      dateRange?: DashboardDateRange;
      accessToken?: string;
      signal?: AbortSignal;
    },
    legacySignal?: AbortSignal
  ): Promise<DashboardOverviewResponse> {
    const dateRange = options?.dateRange ?? "30d";
    const qs = new URLSearchParams({ date_range: dateRange }).toString();
    return apiRequest(`/api/v1/dashboard/overview?${qs}`, {
      schema: dashboardOverviewResponseSchema,
      requireAuth: true,
      accessToken: options?.accessToken,
      signal: options?.signal ?? legacySignal,
    });
  },

  getAuditLogs(
    params?: AuditLogsQueryParams,
    accessToken?: string,
    signal?: AbortSignal
  ): Promise<AuditLogListResponse> {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.set("page", String(params.page));
    if (params?.page_size) searchParams.set("page_size", String(params.page_size));
    if (params?.action) searchParams.set("action", params.action);
    if (params?.entity_type) searchParams.set("entity_type", params.entity_type);

    const qs = searchParams.toString();
    const path = qs ? `/api/v1/audit-logs?${qs}` : "/api/v1/audit-logs";

    return apiRequest(path, {
      schema: auditLogListResponseSchema,
      requireAuth: true,
      accessToken,
      signal,
    });
  },

  updateProfileSettings(
    payload: UpdateProfileSettingsPayload,
    accessToken?: string
  ): Promise<ProfileSettingsResponse> {
    return apiRequest("/api/v1/settings/profile", {
      method: "PATCH",
      body: payload,
      schema: profileSettingsResponseSchema,
      requireAuth: true,
      accessToken,
    });
  },

  updateOrganizationSettings(
    payload: UpdateOrganizationSettingsPayload,
    accessToken?: string
  ): Promise<OrganizationSettingsResponse> {
    return apiRequest("/api/v1/settings/organization", {
      method: "PATCH",
      body: payload,
      schema: organizationSettingsResponseSchema,
      requireAuth: true,
      accessToken,
    });
  },

  getTeamMembers(
    accessToken?: string,
    signal?: AbortSignal
  ): Promise<TeamListResponse> {
    return apiRequest("/api/v1/settings/team", {
      schema: teamListResponseSchema,
      requireAuth: true,
      accessToken,
      signal,
    });
  },

  updateTeamMember(
    memberId: string,
    payload: UpdateTeamMemberPayload,
    accessToken?: string
  ): Promise<TeamMember> {
    return apiRequest(`/api/v1/settings/team/${memberId}`, {
      method: "PATCH",
      body: payload,
      schema: teamMemberSchema,
      requireAuth: true,
      accessToken,
    });
  },

  removeTeamMember(
    memberId: string,
    accessToken?: string
  ): Promise<TeamMemberDeleteResponse> {
    return apiRequest(`/api/v1/settings/team/${memberId}`, {
      method: "DELETE",
      schema: teamMemberDeleteResponseSchema,
      requireAuth: true,
      accessToken,
    });
  },
};
