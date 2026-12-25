import { afterEach, describe, expect, it, vi } from "vitest";

import {
  formatTokenCount,
  getAdminOverview,
  listAdminUsers,
  updateAdminUserRole,
  updateAdminUserStatus,
} from "@/lib/admin-api";
import {
  adminAiMonitoringResponseSchema,
  adminOverviewResponseSchema,
  adminPlatformSettingsResponseSchema,
  adminPlatformSettingsUpdateSchema,
} from "@/lib/admin-types";
import { authMeResponseSchema } from "@/lib/schemas";
import { evaluateRouteAccess } from "@/lib/auth-redirect";

describe("Phase 11 admin Zod schemas", () => {
  it("parses overview, honest null AI telemetry, and authMe super-admin flags", () => {
    const me = authMeResponseSchema.parse({
      user_id: "u1",
      role: "owner",
      organization_id: "org-1",
      is_super_admin: true,
      account_status: "active",
    });
    expect(me.is_super_admin).toBe(true);

    const overview = adminOverviewResponseSchema.parse({
      total_users: 4,
      total_organizations: 2,
      active_organizations: 2,
      avg_eval_pass_rate: null,
      user_growth: [{ date: "2026-12-25", count: 2 }],
    });
    expect(overview.avg_eval_pass_rate).toBeNull();
    expect(overview.user_growth[0]?.count).toBe(2);

    const ai = adminAiMonitoringResponseSchema.parse({
      total_runs: 10,
      completed_runs: 9,
      failed_runs: 1,
      avg_latency_ms: 210,
      total_input_tokens: null,
      total_output_tokens: null,
      total_estimated_cost_usd: null,
      telemetry_available: false,
      top_tools: [{ tool_name: "search_candidates", count: 8, failed_count: 0 }],
    });
    expect(ai.telemetry_available).toBe(false);
    expect(formatTokenCount(ai.total_input_tokens)).toBe("Unavailable");
    expect(formatTokenCount(12500)).toBe("12,500");
  });

  it("enforces zero-secret strict settings update schema", () => {
    const settings = adminPlatformSettingsResponseSchema.parse({
      platform_name: "HirePilot AI",
      branding_subtitle: "Talent Operations",
      maintenance_mode: false,
      feature_flags: { rag_assistant: true },
      integrations: { supabase: true, google_calendar: false },
    });
    expect(settings.integrations.google_calendar).toBe(false);

    expect(() =>
      adminPlatformSettingsUpdateSchema.parse({
        platform_name: "HirePilot",
        gemini_api_key: "should-fail",
      })
    ).toThrow();
  });
});

describe("Phase 11 admin API wrappers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends expected URLs, query params, and PATCH bodies with Bearer header", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ total_users: 1, total_organizations: 1 }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ items: [], total: 0, page: 1, page_size: 20 }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: "u1", account_status: "suspended" }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: "u1", account_status: "active" }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    await getAdminOverview({ accessToken: "tok" });
    await listAdminUsers(
      { page: 2, search: "alice", accountStatus: "active", isSuperAdmin: false },
      { accessToken: "tok" }
    );
    await updateAdminUserStatus("u1", "suspended", "Policy review", {
      accessToken: "tok",
    });
    await updateAdminUserRole(
      "u1",
      { organization_id: "org-1", role: "recruiter" },
      { accessToken: "tok" }
    );

    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain("/api/v1/admin/overview");
    expect(String(fetchSpy.mock.calls[1]?.[0])).toContain(
      "search=alice"
    );
    expect(String(fetchSpy.mock.calls[1]?.[0])).toContain("is_super_admin=false");
    expect(String(fetchSpy.mock.calls[2]?.[0])).toContain(
      "/api/v1/admin/users/u1/status"
    );
    expect(JSON.parse(String(fetchSpy.mock.calls[2]?.[1]?.body))).toEqual({
      status: "suspended",
      reason: "Policy review",
    });
    expect(String(fetchSpy.mock.calls[3]?.[0])).toContain(
      "/api/v1/admin/users/u1/role"
    );
    const headers = fetchSpy.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer tok");
  });
});

describe("Phase 11 admin route protection", () => {
  it("redirects unauthenticated visitors on /admin and nested /admin/* to /login", () => {
    expect(
      evaluateRouteAccess({
        pathname: "/admin",
        isConfigured: true,
        isAuthenticated: false,
      })
    ).toEqual({
      action: "redirect",
      pathname: "/login",
      searchParams: { next: "/admin" },
    });

    expect(
      evaluateRouteAccess({
        pathname: "/admin/users",
        isConfigured: true,
        isAuthenticated: false,
      })
    ).toEqual({
      action: "redirect",
      pathname: "/login",
      searchParams: { next: "/admin/users" },
    });
  });
});
