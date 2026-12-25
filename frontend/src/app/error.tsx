"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("HirePilot route error:", error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 py-12">
      <Card className="w-full max-w-lg border-red-200 bg-white">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-lg bg-red-50 text-red-600">
              <AlertTriangle className="size-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-base">
                Something went wrong in this workspace view
              </CardTitle>
              <CardDescription>
                An unexpected client or rendering error occurred.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#667085]">
            <p className="font-medium text-[#101828]">
              {error.message || "Unexpected application error"}
            </p>
            {error.digest ? (
              <p className="mt-1 font-mono text-[11px]">
                Error digest: {error.digest}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Button type="button" variant="accent" onClick={reset}>
              <RefreshCw className="size-4" aria-hidden="true" />
              Try again
            </Button>
            <Button asChild variant="outline">
              <Link href="/">Return to Overview</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
