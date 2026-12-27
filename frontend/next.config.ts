import withBundleAnalyzer from "@next/bundle-analyzer";
import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
];

const noindexHeaders = [
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const PRIVATE_ROUTE_PREFIXES = [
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

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  async redirects() {
    return [
      { source: "/register", destination: "/signup", permanent: true },
      { source: "/resume-library", destination: "/resumes", permanent: true },
      { source: "/ai-assistant", destination: "/assistant", permanent: true },
    ];
  },
  async rewrites() {
    const backendProxyUrl = process.env.BACKEND_PROXY_URL?.trim().replace(/\/+$/, "");
    if (!backendProxyUrl) return [];
    return [
      {
        source: "/api/v1/:path*",
        destination: `${backendProxyUrl}/api/v1/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      ...PRIVATE_ROUTE_PREFIXES.flatMap((prefix) => [
        { source: prefix, headers: noindexHeaders },
        { source: `${prefix}/:path*`, headers: noindexHeaders },
      ]),
    ];
  },
};

const analyzer = withBundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

export default analyzer(nextConfig);
