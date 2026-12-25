import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";

import { Providers } from "@/app/providers";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://hirepilot.ai"
).replace(/\/+$/, "");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "HirePilot AI — Enterprise Recruitment & Talent Operations",
    template: "%s | HirePilot AI",
  },
  description:
    "Multi-tenant B2B recruitment workspace with structured candidate extraction, rubric matching, human approvals, and audit traceability.",
  openGraph: {
    title: "HirePilot AI — Enterprise Recruitment & Talent Operations",
    description:
      "Multi-tenant B2B recruitment workspace with structured candidate extraction, rubric matching, and human approvals.",
    type: "website",
    siteName: "HirePilot AI",
    locale: "en_US",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "HirePilot AI — Structured Hiring with Explainable AI",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "HirePilot AI — Enterprise Recruitment & Talent Operations",
    description:
      "Multi-tenant B2B recruitment workspace with structured candidate extraction, rubric matching, and human approvals.",
    images: ["/opengraph-image"],
  },
  robots: {
    index: false,
    follow: false,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
