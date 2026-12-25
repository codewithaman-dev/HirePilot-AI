"use client";

import { Inter, JetBrains_Mono } from "next/font/google";
import { AlertTriangle, RefreshCw } from "lucide-react";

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

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 font-sans text-[#101828] antialiased">
        <div className="w-full max-w-md rounded-xl border border-red-200 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600">
              <AlertTriangle className="size-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h1 className="text-base font-semibold text-[#101828]">
                HirePilot AI encountered a critical error
              </h1>
              <p className="text-sm text-[#667085]">
                {error.message || "Unable to render the application shell."}
              </p>
              {error.digest ? (
                <p className="font-mono text-xs text-[#667085]">
                  Digest: {error.digest}
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-5 flex gap-2.5">
            <button
              type="button"
              onClick={reset}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-[#635BFF] px-4 text-sm font-medium text-white hover:bg-[#5249F5]"
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              Reload application
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
