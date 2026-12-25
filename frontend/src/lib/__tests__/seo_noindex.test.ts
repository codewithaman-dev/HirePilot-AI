import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({
  Inter: () => ({ variable: "--font-inter" }),
  JetBrains_Mono: () => ({ variable: "--font-jetbrains-mono" }),
}));

vi.mock("@/app/providers", () => ({
  Providers: ({ children }: { children: unknown }) => children,
}));

const REQUIRED_NOINDEX_PREFIXES = [
  "/admin",
  "/approvals",
  "/assistant",
  "/ai-assistant",
  "/auth",
  "/candidates",
  "/dashboard",
  "/evaluations",
  "/forgot-password",
  "/interviews",
  "/jobs",
  "/login",
  "/matching",
  "/onboarding",
  "/register",
  "/reset-password",
  "/resumes",
  "/resume-library",
  "/settings",
  "/signup",
  "/verify-email",
  "/portal",
  "/client",
  "/api",
];

const PUBLIC_MARKETING_ROUTES = [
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
];

describe("P0 SEO noindex defaults, headers, redirects & counts client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sets root layout metadata robots default to noindex, nofollow", async () => {
    const { metadata } = await import("@/app/layout");
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("emits X-Robots-Tag: noindex, nofollow headers for private routes and leaves public marketing routes unblocked", async () => {
    const { default: nextConfig } = await import("../../../next.config");
    expect(typeof nextConfig.headers).toBe("function");

    const rules = await nextConfig.headers!();
    const globalRule = rules.find((rule) => rule.source === "/(.*)");
    expect(globalRule?.headers).toEqual(
      expect.arrayContaining([
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
      ])
    );

    const noindexSources = rules
      .filter((rule) =>
        rule.headers.some(
          (header) =>
            header.key.toLowerCase() === "x-robots-tag" &&
            header.value === "noindex, nofollow"
        )
      )
      .map((rule) => rule.source);

    for (const prefix of REQUIRED_NOINDEX_PREFIXES) {
      const covered = noindexSources.some(
        (source) => source === prefix || source === `${prefix}/:path*`
      );
      expect(covered, `Missing X-Robots-Tag rule covering ${prefix}`).toBe(true);
    }

    for (const publicRoute of PUBLIC_MARKETING_ROUTES) {
      expect(
        noindexSources.includes(publicRoute) || noindexSources.includes("/(.*)"),
        `Public route ${publicRoute} must not be blocked by X-Robots-Tag`
      ).toBe(false);
    }
  });

  it("configures permanent 308 redirects for canonical route aliases", async () => {
    const { default: nextConfig } = await import("../../../next.config");
    expect(typeof nextConfig.redirects).toBe("function");

    const redirects = await nextConfig.redirects!();
    expect(redirects).toEqual(
      expect.arrayContaining([
        { source: "/register", destination: "/signup", permanent: true },
        { source: "/resume-library", destination: "/resumes", permanent: true },
        { source: "/ai-assistant", destination: "/assistant", permanent: true },
      ])
    );
  });

  it("fetches lightweight badge counts from /api/v1/dashboard/counts", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          organization_id: "22222222-2222-2222-2222-222222222222",
          pending_approvals: 4,
          upcoming_interviews: 2,
          active_jobs: 5,
          candidates: 19,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const { apiClient } = await import("@/lib/api");
    const counts = await apiClient.getDashboardCounts({
      accessToken: "jwt-token-123",
    });
    expect(fetchMock.mock.calls[0][0]).toContain("/api/v1/dashboard/counts");
    expect(counts).toEqual({
      organization_id: "22222222-2222-2222-2222-222222222222",
      pending_approvals: 4,
      upcoming_interviews: 2,
      active_jobs: 5,
      candidates: 19,
    });
  });
});
