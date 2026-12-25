import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiClient, apiRequest } from "@/lib/api";
import { resolveSafeRedirectPath } from "@/lib/auth-redirect";
import { parsePublicEnv } from "@/lib/env";
import { APP_NAV_ITEMS, getNavItemForPath } from "@/lib/navigation";
import {
  auditLogListResponseSchema,
  authMeResponseSchema,
  bootstrapOrganizationResponseSchema,
  dashboardOverviewResponseSchema,
  databaseHealthResponseSchema,
  healthResponseSchema,
  loginFormSchema,
  onboardingFormSchema,
  signupFormSchema,
} from "@/lib/schemas";

describe("Navigation configuration", () => {
  it("exposes the exact 10 workspace navigation items", () => {
    expect(APP_NAV_ITEMS).toHaveLength(10);
    expect(APP_NAV_ITEMS.map((item) => [item.label, item.href])).toEqual([
      ["Overview", "/dashboard"],
      ["Candidates", "/candidates"],
      ["Resume Library", "/resumes"],
      ["Job Descriptions", "/jobs"],
      ["AI Matching", "/matching"],
      ["AI Assistant", "/assistant"],
      ["Interview Management", "/interviews"],
      ["Approvals", "/approvals"],
      ["Evaluations", "/evaluations"],
      ["Settings", "/settings"],
    ]);
  });

  it("resolves active navigation item by pathname", () => {
    expect(getNavItemForPath("/dashboard").id).toBe("overview");
    expect(getNavItemForPath("/approvals").id).toBe("approvals");
    expect(getNavItemForPath("/settings/profile").id).toBe("settings");
    expect(getNavItemForPath("/unknown").id).toBe("overview");
  });
});

describe("Auth callback safe redirect resolution", () => {
  it("allows safe relative paths and rejects open-redirect payloads", () => {
    expect(resolveSafeRedirectPath("/onboarding")).toBe("/onboarding");
    expect(resolveSafeRedirectPath("/settings?tab=health")).toBe(
      "/settings?tab=health"
    );
    expect(resolveSafeRedirectPath(null)).toBe("/onboarding");
    expect(resolveSafeRedirectPath("")).toBe("/onboarding");
    expect(resolveSafeRedirectPath("//evil.com")).toBe("/onboarding");
    expect(resolveSafeRedirectPath("/\\evil.com")).toBe("/onboarding");
    expect(resolveSafeRedirectPath("https://evil.com/phish")).toBe(
      "/onboarding"
    );
  });
});

describe("Public environment parsing", () => {
  it("marks placeholder or missing Supabase values as unconfigured", () => {
    expect(parsePublicEnv({}).isSupabaseConfigured).toBe(false);
    expect(
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: "https://your-project-ref.supabase.co",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "your-supabase-anon-key",
      }).isSupabaseConfigured
    ).toBe(false);
    expect(
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: "not-a-url",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "abcdefghijklmnopqrstuvwxyz",
      }).isSupabaseConfigured
    ).toBe(false);
  });

  it("accepts valid Supabase credentials and strips trailing slash on API URL", () => {
    const parsed = parsePublicEnv({
      NEXT_PUBLIC_SUPABASE_URL: "https://demo-project.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.demo",
      NEXT_PUBLIC_API_URL: "http://localhost:8000/",
    });

    expect(parsed.isSupabaseConfigured).toBe(true);
    expect(parsed.apiUrl).toBe("http://localhost:8000");
  });
});

describe("Zod form and API schemas", () => {
  it("validates login, signup, and onboarding form inputs", () => {
    expect(
      loginFormSchema.safeParse({
        email: "recruiter@acme.com",
        password: "strong-password",
      }).success
    ).toBe(true);

    expect(
      loginFormSchema.safeParse({
        email: "invalid-email",
        password: "123",
      }).success
    ).toBe(false);

    expect(
      signupFormSchema.safeParse({
        fullName: "Alex Rivera",
        email: "alex@acme.com",
        password: "password123",
        confirmPassword: "different-password",
      }).success
    ).toBe(false);

    expect(
      onboardingFormSchema.safeParse({
        fullName: "Alex Rivera",
        organizationName: "Acme Talent Ops",
        organizationType: "Startup",
        roleInOrganization: "Head of Talent",
        teamSize: "11-50",
        slug: "INVALID_SLUG!",
      }).success
    ).toBe(false);

    expect(
      onboardingFormSchema.safeParse({
        fullName: "Alex Rivera",
        organizationName: "Acme Talent Ops",
        organizationType: "Startup",
        roleInOrganization: "Head of Talent",
        teamSize: "11-50",
        slug: "acme-talent-ops",
      }).success
    ).toBe(true);
  });

  it("parses backend health, database health, auth, overview, and audit payloads", () => {
    const health = healthResponseSchema.parse({
      status: "ok",
      service: "HirePilot AI API",
      version: "0.1.0",
      environment: "development",
      timestamp: "2026-12-19T14:00:00+00:00",
      dependencies: {
        supabase: { configured: true, reachable: true, status: "ready" },
        database: { configured: true, reachable: true, status: "ready" },
        gemini: { configured: false, reachable: false, status: "unconfigured" },
      },
    });
    expect(health.dependencies.database.status).toBe("ready");

    const dbNotConfigured = databaseHealthResponseSchema.parse({
      status: "not_configured",
      configured: false,
      reachable: false,
      latency_ms: null,
      detail: "Supabase credentials are not configured.",
      checked_at: "2026-12-19T14:00:00+00:00",
    });
    expect(dbNotConfigured.status).toBe("not_configured");
    expect(dbNotConfigured.reachable).toBe(false);

    const dbConnected = databaseHealthResponseSchema.parse({
      status: "connected",
      configured: true,
      reachable: true,
      latency_ms: 18,
      detail: "Connected to Supabase PostgreSQL.",
      checked_at: "2026-12-19T14:00:00+00:00",
    });
    expect(dbConnected.latency_ms).toBe(18);

    const me = authMeResponseSchema.parse({
      user_id: "11111111-1111-1111-1111-111111111111",
      email: "admin@acme.com",
      full_name: "Admin User",
      role: "admin",
      organization_id: "22222222-2222-2222-2222-222222222222",
      organization: {
        id: "22222222-2222-2222-2222-222222222222",
        name: "Acme",
        slug: "acme",
      },
    });
    expect(me.organization?.slug).toBe("acme");

    const bootstrapped = bootstrapOrganizationResponseSchema.parse({
      organization: {
        id: "22222222-2222-2222-2222-222222222222",
        name: "Acme",
        slug: "acme",
      },
      user_id: "11111111-1111-1111-1111-111111111111",
      role: "admin",
      already_existed: false,
    });
    expect(bootstrapped.already_existed).toBe(false);

    const overview = dashboardOverviewResponseSchema.parse({
      organization_id: "22222222-2222-2222-2222-222222222222",
      counts: {
        candidates: 3,
        resumes: 4,
        active_jobs: 2,
        pending_approvals: 1,
        upcoming_interviews: 1,
      },
      pending_approvals: [],
      upcoming_interviews: [],
      recent_agent_runs: [],
      recent_audit_logs: [],
    });
    expect(overview.counts.pending_approvals).toBe(1);

    const audit = auditLogListResponseSchema.parse({
      items: [
        {
          id: "33333333-3333-3333-3333-333333333333",
          organization_id: "22222222-2222-2222-2222-222222222222",
          actor_id: "11111111-1111-1111-1111-111111111111",
          actor_type: "user",
          action: "organization.bootstrapped",
          entity_type: "organization",
          entity_id: "22222222-2222-2222-2222-222222222222",
          details: {},
          created_at: "2026-12-19T14:00:00+00:00",
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
      has_more: false,
    });
    expect(audit.items[0].organization_id).toBe(
      "22222222-2222-2222-2222-222222222222"
    );
  });
});

describe("API client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects authenticated requests when no access token is present", async () => {
    await expect(apiClient.getMe()).rejects.toMatchObject({
      status: 401,
      code: "unauthenticated",
    });
  });

  it("fetches database health without requiring authentication", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "not_configured",
          configured: false,
          reachable: false,
          latency_ms: null,
          detail: "Supabase credentials are missing.",
          checked_at: "2026-12-19T14:00:00+00:00",
        }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await apiClient.getDatabaseHealth();
    expect(result.status).toBe("not_configured");
    expect(fetchMock.mock.calls[0][0]).toContain("/api/v1/health/db");
  });

  it("attaches bearer token and parses structured backend errors", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          detail: "Organization membership missing",
          error: {
            code: "http_403",
            message: "Organization membership missing",
            request_id: "req-123",
          },
        }),
        {
          status: 403,
          headers: {
            "content-type": "application/json",
            "X-Request-ID": "req-123",
          },
        }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiClient.getMe("test-jwt-token")).rejects.toBeInstanceOf(
      ApiError
    );

    const [, init] = fetchMock.mock.calls[0];
    const headers = init?.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer test-jwt-token");
  });

  it("validates response payloads against Zod schemas", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ unexpected: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiRequest("/health", {
        schema: healthResponseSchema,
        requireAuth: false,
      })
    ).rejects.toMatchObject({
      code: "invalid_response_schema",
    });
  });
});
