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
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <Card className="w-full max-w-lg border-hp-error/30 bg-card">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-hp-error-soft text-hp-error-text">
              <AlertTriangle className="size-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-semibold leading-none tracking-tight text-foreground">
                Something went wrong in this workspace view
              </h1>
              <CardDescription className="mt-1.5">
                An unexpected client or rendering error occurred.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border border-border bg-background p-3 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">
              {error.message || "Unexpected application error"}
            </p>
            {error.digest ? (
              <p className="mt-1 font-mono text-xs">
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
              <Link href="/dashboard">Return to Dashboard</Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/">Back to Home</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
