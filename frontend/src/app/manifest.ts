import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HirePilot AI",
    short_name: "HirePilot AI",
    description:
      "Multi-tenant B2B recruitment operations with structured parsing, evidence-cited matching, and explicit human approvals.",
    start_url: "/",
    display: "standalone",
    background_color: "#F8FAFC",
    theme_color: "#101828",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
