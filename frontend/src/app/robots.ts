import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/login", "/signup", "/forgot-password"],
        disallow: [
          "/api/",
          "/auth/",
          "/onboarding",
          "/reset-password",
          "/candidates",
          "/resumes",
          "/jobs",
          "/matching",
          "/assistant",
          "/interviews",
          "/approvals",
          "/evaluations",
          "/settings",
          "/admin",
        ],
      },
    ],
  };
}
