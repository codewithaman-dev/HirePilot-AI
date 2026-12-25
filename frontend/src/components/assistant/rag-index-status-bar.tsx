"use client";

import { Database, Loader2, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { RagStatusResponse } from "@/lib/phase5-types";
import { cn } from "@/lib/utils";

export interface RagIndexStatusBarProps {
  status: RagStatusResponse | undefined;
  isLoading: boolean;
  isError: boolean;
  canIndex: boolean;
  isIndexing: boolean;
  onIndexAll: (force?: boolean) => void;
  onRetry?: () => void;
  className?: string;
}

export function RagIndexStatusBar({
  status,
  isLoading,
  isError,
  canIndex,
  isIndexing,
  onIndexAll,
  onRetry,
  className,
}: RagIndexStatusBarProps) {
  if (isLoading) {
    return (
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2",
          className
        )}
      >
        <div className="flex items-center gap-2.5">
          <Skeleton className="size-4 rounded" />
          <Skeleton className="h-4 w-56" />
        </div>
        <Skeleton className="h-8 w-28 rounded-md" />
      </div>
    );
  }

  if (isError || !status) {
    return (
      <div
        role="status"
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-[#101828]",
          className
        )}
      >
        <span className="flex items-center gap-2">
          <Database className="size-3.5 text-amber-600" aria-hidden="true" />
          Unable to load RAG index status.
        </span>
        {onRetry ? (
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Retry
          </Button>
        ) : null}
      </div>
    );
  }

  const pendingCount = status.not_indexed_resumes;
  const failedCount = status.failed_resumes;

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2",
        className
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#1D2939]">
        <span className="flex items-center gap-1.5 font-medium text-[#101828]">
          <Database className="size-3.5 text-[#14B8A6]" aria-hidden="true" />
          <span className="tabular-nums">
            {status.indexed_resumes}/{status.total_resumes}
          </span>{" "}
          resumes indexed
        </span>
        <span className="text-[#CBD5E1]" aria-hidden="true">
          ·
        </span>
        <span className="tabular-nums text-[#667085]">
          {status.total_chunks} chunks
        </span>
        <span className="text-[#CBD5E1]" aria-hidden="true">
          ·
        </span>
        <span className="font-mono text-[11px] text-[#667085]">
          {status.embedding_model} ({status.embedding_dimensions}d)
        </span>
        {pendingCount > 0 ? (
          <Badge variant="outline" className="h-5 text-[11px] text-amber-700 border-amber-200 bg-amber-50 tabular-nums">
            {pendingCount} pending
          </Badge>
        ) : null}
        {failedCount > 0 ? (
          <Badge variant="outline" className="h-5 text-[11px] text-red-700 border-red-200 bg-red-50 tabular-nums">
            {failedCount} failed
          </Badge>
        ) : null}
      </div>

      {canIndex ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onIndexAll(false)}
          disabled={isIndexing || status.total_resumes === 0}
          className="h-8 text-xs"
        >
          {isIndexing ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="size-3.5" aria-hidden="true" />
          )}
          {isIndexing ? "Indexing..." : "Index resumes"}
        </Button>
      ) : (
        <span className="text-[11px] text-[#667085]">Read-only index access</span>
      )}
    </div>
  );
}
