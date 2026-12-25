"use client";

import { Database, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useDatabaseHealth } from "@/hooks/use-workspace";
import type { DatabaseHealthResponse } from "@/lib/schemas";
import { cn } from "@/lib/utils";

function formatDbStatusLabel(status?: DatabaseHealthResponse["status"]): string {
  if (status === "connected") return "Connected";
  if (status === "not_configured") return "Not configured";
  if (status === "unreachable") return "Unreachable";
  return "Checking";
}

function dbBadgeVariant(
  status?: DatabaseHealthResponse["status"]
): "teal" | "secondary" | "destructive" | "accent" {
  if (status === "connected") return "teal";
  if (status === "not_configured") return "secondary";
  if (status === "unreachable") return "destructive";
  return "accent";
}

export function DatabaseStatusCard() {
  const dbHealthQuery = useDatabaseHealth();

  return (
    <Card>
      <CardHeader className="border-b border-[#E2E8F0]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-[#F8FAFC] text-[#635BFF]">
              <Database className="size-4" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-base">
                Supabase Database Connection
              </CardTitle>
              <CardDescription>
                Live probe via{" "}
                <code className="font-mono text-xs">/api/v1/health/db</code>
              </CardDescription>
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void dbHealthQuery.refetch();
            }}
            disabled={dbHealthQuery.isFetching}
          >
            <RefreshCw
              className={cn(
                "size-3.5",
                dbHealthQuery.isFetching && "animate-spin"
              )}
              aria-hidden="true"
            />
            Check
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {dbHealthQuery.isLoading ? (
          <p className="text-sm text-[#667085]">
            Probing backend database connectivity...
          </p>
        ) : dbHealthQuery.isError ? (
          <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50/70 p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#101828]">
                Backend Health Endpoint Unreachable
              </span>
              <Badge variant="destructive">Unreachable</Badge>
            </div>
            <p className="text-[#667085]">{dbHealthQuery.error.message}</p>
          </div>
        ) : dbHealthQuery.data ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-[#101828]">
                  PostgreSQL / PostgREST Status
                </p>
                <p className="text-xs text-[#667085]">
                  {dbHealthQuery.data.detail}
                </p>
              </div>
              <Badge variant={dbBadgeVariant(dbHealthQuery.data.status)}>
                {formatDbStatusLabel(dbHealthQuery.data.status)}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#667085]">
              <span>
                Configured:{" "}
                <strong className="font-medium text-[#101828]">
                  {dbHealthQuery.data.configured ? "Yes" : "No"}
                </strong>
              </span>
              <span>
                Latency:{" "}
                <strong className="font-mono font-medium text-[#101828]">
                  {dbHealthQuery.data.latency_ms !== null &&
                  dbHealthQuery.data.latency_ms !== undefined
                    ? `${dbHealthQuery.data.latency_ms} ms`
                    : "—"}
                </strong>
              </span>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
