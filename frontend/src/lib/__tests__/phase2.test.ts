import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "@/lib/api";
import {
  PROTECTED_APP_ROUTES,
  PUBLIC_AUTH_ROUTES,
  evaluateRouteAccess,
  isGuestOnlyAuthRoute,
  isProtectedAppRoute,
  isPublicAuthRoute,
} from "@/lib/auth-redirect";
import {
  authMeResponseSchema,
  bootstrapOrganizationResponseSchema,
  dashboardOverviewResponseSchema,
  forgotPasswordFormSchema,
  onboardingFormSchema,
  organizationSettingsFormSchema,
  organizationSettingsResponseSchema,
  profileSettingsFormSchema,
  profileSettingsResponseSchema,
  resetPasswordFormSchema,
  teamListResponseSchema,
  teamMemberDeleteResponseSchema,
} from "@/lib/schemas";

describe("Phase 2 auth & onboarding schemas", () => {
  it("validates forgot-password and reset-password schemas", () => {
    expect(
      forgotPasswordFormSchema.safeParse({ email: "alex@acme.com" }).success
    ).toBe(true);
    expect(
      forgotPasswordFormSchema.safeParse({ email: "bad-email" }).success
    ).toBe(false);

    expect(
      resetPasswordFormSchema.safeParse({
        password: "new-strong-password",
        confirmPassword: "new-strong-password",
      }).success
    ).toBe(true);
    expect(
      resetPasswordFormSchema.safeParse({
        password: "new-strong-password",
        confirmPassword: "mismatch-password",
      }).success
    ).toBe(false);
    expect(
      resetPasswordFormSchema.safeParse({
        password: "short",
        confirmPassword: "short",
      }).success
    ).toBe(false);
  });

  it("validates multi-field onboarding schema", () => {
    expect(
      onboardingFormSchema.safeParse({
        fullName: "Alex Rivera",
        organizationName: "Acme Recruiting",
        organizationType: "Staffing & Recruiting Agency",
        roleInOrganization: "Lead Recruiter",
        teamSize: "51-200",
        slug: "acme-recruiting",
      }).success
    ).toBe(true);

    expect(
      onboardingFormSchema.safeParse({
        fullName: "Alex Rivera",
        organizationName: "Acme Recruiting",
        organizationType: "Invalid Type",
        roleInOrganization: "Lead Recruiter",
        teamSize: "51-200",
      }).success
    ).toBe(false);

    expect(
      onboardingFormSchema.safeParse({
        fullName: "Alex Rivera",
        organizationName: "Acme Recruiting",
        organizationType: "Startup",
        roleInOrganization: "Founder / Executive",
        teamSize: "2-5",
      }).success
    ).toBe(false);
  });
});

describe("Phase 2 route protection rules", () => {
  it("classifies protected and public auth routes accurately", () => {
    for (const route of PROTECTED_APP_ROUTES) {
      expect(isProtectedAppRoute(route)).toBe(true);
    }
    for (const route of PUBLIC_AUTH_ROUTES) {
      expect(isPublicAuthRoute(route)).toBe(true);
      expect(isProtectedAppRoute(route)).toBe(false);
    }
    expect(isGuestOnlyAuthRoute("/login")).toBe(true);
    expect(isGuestOnlyAuthRoute("/signup")).toBe(true);
    expect(isGuestOnlyAuthRoute("/forgot-password")).toBe(true);
    expect(isGuestOnlyAuthRoute("/reset-password")).toBe(false);
    expect(isGuestOnlyAuthRoute("/auth/callback")).toBe(false);
  });

  it("does not redirect when Supabase is unconfigured", () => {
    expect(
      evaluateRouteAccess({
        pathname: "/",
        isConfigured: false,
        isAuthenticated: false,
      })
    ).toEqual({ action: "allow" });
  });

  it("redirects unauthenticated visitors on protected routes to /login?next=<pathname>", () => {
    for (const route of PROTECTED_APP_ROUTES) {
      expect(
        evaluateRouteAccess({
          pathname: route,
          isConfigured: true,
          isAuthenticated: false,
        })
      ).toEqual({
        action: "redirect",
        pathname: "/login",
        searchParams: { next: route },
      });
    }

    expect(
      evaluateRouteAccess({
        pathname: "/login",
        isConfigured: true,
        isAuthenticated: false,
      })
    ).toEqual({ action: "allow" });
  });

  it("redirects authenticated visitors away from guest-only auth routes to /dashboard", () => {
    for (const route of ["/login", "/signup", "/forgot-password"]) {
      expect(
        evaluateRouteAccess({
          pathname: route,
          isConfigured: true,
          isAuthenticated: true,
        })
      ).toEqual({
        action: "redirect",
        pathname: "/dashboard",
      });
    }

    expect(
      evaluateRouteAccess({
        pathname: "/reset-password",
        isConfigured: true,
        isAuthenticated: true,
      })
    ).toEqual({ action: "allow" });

    expect(
      evaluateRouteAccess({
        pathname: "/settings",
        isConfigured: true,
        isAuthenticated: true,
      })
    ).toEqual({ action: "allow" });
  });

  it("allows unauthenticated visitors on public marketing and metadata routes", () => {
    for (const route of [
      "/",
      "/features",
      "/solutions",
      "/security",
      "/about",
      "/faq",
      "/privacy",
      "/terms",
      "/pricing",
      "/contact",
      "/robots.txt",
      "/sitemap.xml",
      "/llms.txt",
      "/opengraph-image",
      "/manifest.webmanifest",
    ]) {
      expect(isProtectedAppRoute(route), `${route} should not be protected`).toBe(false);
      expect(
        evaluateRouteAccess({
          pathname: route,
          isConfigured: true,
          isAuthenticated: false,
        })
      ).toEqual({ action: "allow" });
    }
  });
});

describe("Phase 2 dashboard & settings schemas and API calls", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("validates settings forms and Phase 2 API responses", () => {
    expect(
      profileSettingsFormSchema.safeParse({
        fullName: "Jordan Lee",
        roleInOrganization: "Head of Talent",
      }).success
    ).toBe(true);

    expect(
      organizationSettingsFormSchema.safeParse({
        name: "Acme Talent",
        organizationType: "Mid-Market / Enterprise",
        teamSize: "201-1000",
      }).success
    ).toBe(true);

    const me = authMeResponseSchema.parse({
      user_id: "11111111-1111-1111-1111-111111111111",
      email: "owner@acme.com",
      full_name: "Jordan Lee",
      role: "owner",
      role_in_organization: "Founder / Executive",
      onboarding_completed: true,
      permissions: {
        candidates: ["read", "write", "delete"],
        settings: ["read", "write", "billing", "transfer_ownership"],
        team: ["read", "write", "manage_owners"],
      },
      organization_id: "22222222-2222-2222-2222-222222222222",
      organization: {
        id: "22222222-2222-2222-2222-222222222222",
        name: "Acme",
        slug: "acme",
        organization_type: "Startup",
        team_size: "11-50",
      },
    });
    expect(me.role).toBe("owner");
    expect(me.onboarding_completed).toBe(true);

    const bootstrap = bootstrapOrganizationResponseSchema.parse({
      organization: {
        id: "22222222-2222-2222-2222-222222222222",
        name: "Acme",
        slug: "acme",
        organization_type: "Startup",
        team_size: "11-50",
      },
      user_id: "11111111-1111-1111-1111-111111111111",
      role: "owner",
      role_in_organization: "Founder / Executive",
      onboarding_completed: true,
      already_existed: false,
    });
    expect(bootstrap.onboarding_completed).toBe(true);

    const overview = dashboardOverviewResponseSchema.parse({
      organization_id: "22222222-2222-2222-2222-222222222222",
      date_range: "90d",
      counts: {
        candidates: 5,
        resumes: 4,
        candidates_processed: 3,
        active_jobs: 2,
        avg_match_score: null,
        pending_approvals: 1,
        upcoming_interviews: 0,
      },
      pipeline_breakdown: [
        { stage: "new", count: 2 },
        { stage: "parsed", count: 3 },
      ],
      match_distribution: [
        { bucket: "0-49", count: 0 },
        { bucket: "50-69", count: 0 },
        { bucket: "70-84", count: 0 },
        { bucket: "85-100", count: 0 },
      ],
      activity_series: [
        { date: "2026-12-19", candidates: 2, matches: 0, agent_runs: 1 },
      ],
      recent_candidates: [
        {
          id: "33333333-3333-3333-3333-333333333333",
          full_name: "Samira Patel",
          current_title: "Staff Engineer",
          location: "Remote",
          pipeline_stage: "parsed",
          created_at: "2026-12-19T12:00:00Z",
        },
      ],
      recent_job_matches: [],
      pending_approvals: [],
      upcoming_interviews: [],
      recent_agent_runs: [],
      recent_audit_logs: [],
    });
    expect(overview.counts.avg_match_score).toBeNull();
    expect(overview.counts.candidates_processed).toBe(3);

    const team = teamListResponseSchema.parse({
      organization_id: "22222222-2222-2222-2222-222222222222",
      members: [
        {
          id: "44444444-4444-4444-4444-444444444444",
          user_id: "11111111-1111-1111-1111-111111111111",
          email: "owner@acme.com",
          full_name: "Jordan Lee",
          role_in_organization: "Founder / Executive",
          role: "owner",
          status: "active",
        },
      ],
      total: 1,
    });
    expect(team.members).toHaveLength(1);
  });

  it("queries dashboard overview with date_range and calls settings endpoints", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            organization_id: "22222222-2222-2222-2222-222222222222",
            date_range: "7d",
            counts: {
              candidates: 1,
              resumes: 1,
              candidates_processed: 1,
              active_jobs: 1,
              avg_match_score: 88.5,
              pending_approvals: 0,
              upcoming_interviews: 0,
            },
            pipeline_breakdown: [],
            match_distribution: [],
            activity_series: [],
            recent_candidates: [],
            recent_job_matches: [],
            pending_approvals: [],
            upcoming_interviews: [],
            recent_agent_runs: [],
            recent_audit_logs: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "11111111-1111-1111-1111-111111111111",
            email: "owner@acme.com",
            full_name: "Jordan Lee",
            role_in_organization: "Head of Talent",
            onboarding_completed: true,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "22222222-2222-2222-2222-222222222222",
            name: "Acme Updated",
            slug: "acme",
            organization_type: "Startup",
            team_size: "11-50",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            deleted: true,
            member_id: "44444444-4444-4444-4444-444444444444",
            organization_id: "22222222-2222-2222-2222-222222222222",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    vi.stubGlobal("fetch", fetchMock);

    const overview = await apiClient.getDashboardOverview({
      dateRange: "7d",
      accessToken: "token-123",
    });
    expect(overview.counts.avg_match_score).toBe(88.5);
    expect(fetchMock.mock.calls[0][0]).toContain(
      "/api/v1/dashboard/overview?date_range=7d"
    );

    const profileRes = profileSettingsResponseSchema.parse(
      await apiClient.updateProfileSettings(
        { full_name: "Jordan Lee", role_in_organization: "Head of Talent" },
        "token-123"
      )
    );
    expect(profileRes.role_in_organization).toBe("Head of Talent");
    expect(fetchMock.mock.calls[1][1]?.method).toBe("PATCH");

    const orgRes = organizationSettingsResponseSchema.parse(
      await apiClient.updateOrganizationSettings(
        { name: "Acme Updated" },
        "token-123"
      )
    );
    expect(orgRes.name).toBe("Acme Updated");

    const delRes = teamMemberDeleteResponseSchema.parse(
      await apiClient.removeTeamMember(
        "44444444-4444-4444-4444-444444444444",
        "token-123"
      )
    );
    expect(delRes.deleted).toBe(true);
    expect(fetchMock.mock.calls[3][1]?.method).toBe("DELETE");
  });
});
