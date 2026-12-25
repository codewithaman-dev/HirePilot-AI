"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface ErrorStateProps {
  title?: string;
  message: string;
  code?: string;
  requestId?: string;
  onRetry?: () => void;
  isRetrying?: boolean;
  className?: string;
}

export function ErrorState({
  title = "Unable to load workspace data",
  message,
  code,
  requestId,
  onRetry,
  isRetrying = false,
  className,
}: ErrorStateProps) {
  return (
    <Card className={cn("border-hp-error/25 bg-card", className)} role="alert">
      <CardContent className="flex flex-col gap-4 py-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-hp-error-soft text-hp-error-text">
            <AlertTriangle className="size-4" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
            <p className="text-sm text-muted-foreground">{message}</p>
            {code || requestId ? (
              <p className="font-mono text-xs text-muted-foreground">
                {code ? `Code: ${code}` : ""}
                {code && requestId ? " · " : ""}
                {requestId ? `Request ID: ${requestId}` : ""}
              </p>
            ) : null}
          </div>
        </div>

        {onRetry ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRetry}
            disabled={isRetrying}
            className="shrink-0"
          >
            <RefreshCw
              className={cn("size-3.5", isRetrying && "animate-spin")}
              aria-hidden="true"
            />
            {isRetrying ? "Retrying..." : "Retry"}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
