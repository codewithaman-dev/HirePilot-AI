import { describe, expect, it, vi } from "vitest";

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

describe("P0 SEO noindex defaults and headers", () => {
  it("sets root layout metadata robots default to noindex, nofollow", async () => {
    const { metadata } = await import("@/app/layout");
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("emits X-Robots-Tag: noindex, nofollow headers for private, auth, and admin routes", async () => {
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
  });
});
