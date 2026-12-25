import type { MetadataRoute } from "next";

const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://hirepilot.ai"
).replace(/\/+$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/features",
          "/solutions",
          "/security",
          "/pricing",
          "/about",
          "/faq",
          "/privacy",
          "/terms",
          "/contact",
          "/blog",
        ],
        disallow: [
          "/api/",
          "/auth/",
          "/dashboard",
          "/login",
          "/signup",
          "/register",
          "/forgot-password",
          "/reset-password",
          "/verify-email",
          "/onboarding",
          "/candidates",
          "/resumes",
          "/resume-library",
          "/jobs",
          "/matching",
          "/assistant",
          "/ai-assistant",
          "/interviews",
          "/approvals",
          "/evaluations",
          "/settings",
          "/admin",
          "/portal",
          "/client",
        ],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
