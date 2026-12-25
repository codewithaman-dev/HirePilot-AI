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

export const metadata: Metadata = {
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
      <body className="min-h-screen bg-[#F8FAFC] font-sans text-[#101828] antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
