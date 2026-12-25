"use client";

import { useState } from "react";
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  RotateCw,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { Badge } from "@/components/ui/badge";
import {
  formatToolNameLabel,
  getToolStatusMeta,
} from "@/lib/agent-api";
import type { ToolActivityItem, ToolStepStatus } from "@/lib/agent-types";
import { cn } from "@/lib/utils";

export interface ToolActivityTimelineProps {
  items: readonly ToolActivityItem[];
  defaultExpanded?: boolean;
  className?: string;
}

function StatusIcon({ status }: { status: ToolStepStatus }) {
  switch (status) {
    case "completed":
      return <CheckCircle2 className="size-3.5 text-hp-teal-text" aria-hidden="true" />;
    case "running":
      return (
        <Loader2
          className="size-3.5 animate-spin text-hp-accent-text"
          aria-hidden="true"
        />
      );
    case "awaiting_approval":
      return <ShieldAlert className="size-3.5 text-amber-600" aria-hidden="true" />;
    case "blocked":
      return <Ban className="size-3.5 text-red-600" aria-hidden="true" />;
    case "timed_out":
      return <Clock className="size-3.5 text-red-600" aria-hidden="true" />;
    case "failed":
      return <AlertCircle className="size-3.5 text-red-600" aria-hidden="true" />;
    case "pending":
    default:
      return <Clock className="size-3.5 text-muted-foreground" aria-hidden="true" />;
  }
}

function statusBadgeClass(tone: ReturnType<typeof getToolStatusMeta>["tone"]) {
  switch (tone) {
    case "teal":
      return "border-hp-teal/30 bg-hp-teal-soft text-hp-teal-text";
    case "indigo":
      return "border-hp-accent/30 bg-hp-accent-soft text-hp-accent-text";
    case "amber":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "red":
      return "border-red-200 bg-red-50 text-red-700";
    case "slate":
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}

function formatSummaryEntries(summary: Record<string, unknown>): [string, string][] {
  return Object.entries(summary)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .slice(0, 8)
    .map(([key, value]) => {
      const label = key.replace(/_/g, " ");
      if (typeof value === "string") return [label, value];
      if (typeof value === "number" || typeof value === "boolean") {
        return [label, String(value)];
      }
      if (Array.isArray(value)) {
        return [
          label,
          value
            .slice(0, 5)
            .map((v) => (typeof v === "string" ? v : JSON.stringify(v)))
            .join(", ") + (value.length > 5 ? ` (+${value.length - 5})` : ""),
        ];
      }
      return [label, JSON.stringify(value)];
    });
}

export function ToolActivityTimeline({
  items,
  defaultExpanded = false,
  className,
}: ToolActivityTimelineProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [openStepIds, setOpenStepIds] = useState<Record<string, boolean>>({});

  if (items.length === 0) return null;

  const hasMock = items.some((item) => item.is_mock);
  const hasRunning = items.some((item) => item.status === "running");
  const hasApproval = items.some((item) => item.status === "awaiting_approval");
  const failedCount = items.filter(
    (item) =>
      item.status === "failed" ||
      item.status === "timed_out" ||
      item.status === "blocked"
  ).length;

  const toggleStep = (id: string, currentlyOpen: boolean) => {
    setOpenStepIds((prev) => ({ ...prev, [id]: !currentlyOpen }));
  };

  return (
    <section
      aria-label="Tool activity timeline"
      className={cn(
        "rounded-lg border border-border bg-background",
        className
      )}
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 rounded-lg"
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {expanded ? (
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          ) : (
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <Wrench className="size-3.5 shrink-0 text-hp-accent-text" aria-hidden="true" />
          <span className="font-semibold text-foreground">
            Tool activity
          </span>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            ({items.length} {items.length === 1 ? "step" : "steps"})
          </span>
          {hasRunning ? (
            <Badge
              variant="outline"
              className="h-5 gap-1 border-hp-accent/30 bg-hp-accent-soft text-xs text-hp-accent-text"
            >
              <Loader2 className="size-2.5 animate-spin" aria-hidden="true" />
              Running
            </Badge>
          ) : null}
          {hasApproval ? (
            <Badge
              variant="outline"
              className="h-5 border-amber-200 bg-amber-50 text-xs text-amber-800"
            >
              Approval needed
            </Badge>
          ) : null}
          {failedCount > 0 ? (
            <Badge
              variant="outline"
              className="h-5 border-red-200 bg-red-50 text-xs text-red-700 tabular-nums"
            >
              {failedCount} issue{failedCount === 1 ? "" : "s"}
            </Badge>
          ) : null}
          {hasMock ? (
            <Badge
              variant="outline"
              className="h-5 border-amber-200 bg-amber-50 text-xs text-amber-800"
            >
              Mock provider
            </Badge>
          ) : null}
        </div>
        <span className="shrink-0 text-xs font-medium text-muted-foreground">
          {expanded ? "Hide" : "Inspect"}
        </span>
      </button>

      <AnimatePresence initial={false}>
        {expanded ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="overflow-hidden"
          >
            <ol
              role="list"
              className="space-y-1.5 border-t border-border px-3 py-2.5"
            >
              {items.map((step) => {
                const statusMeta = getToolStatusMeta(step.status);
                const argEntries = formatSummaryEntries(step.arguments_summary);
                const resultEntries = formatSummaryEntries(step.result_summary);
                const hasDetails =
                  argEntries.length > 0 ||
                  resultEntries.length > 0 ||
                  Boolean(step.error) ||
                  Boolean(step.provider);
                const stepOpen = openStepIds[step.id] ?? Boolean(step.error);

                return (
                  <li
                    key={step.id}
                    className="rounded-md border border-border bg-card"
                  >
                    <button
                      type="button"
                      disabled={!hasDetails}
                      onClick={() => hasDetails && toggleStep(step.id, stepOpen)}
                      aria-expanded={hasDetails ? stepOpen : undefined}
                      className={cn(
                        "flex w-full flex-wrap items-center justify-between gap-2 px-2.5 py-2 text-left text-xs rounded-md",
                        hasDetails
                          ? "hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                          : "cursor-default"
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <StatusIcon status={step.status} />
                        <span className="font-medium text-foreground truncate">
                          {formatToolNameLabel(step.tool_name)}
                        </span>
                        <Badge
                          variant="outline"
                          className={cn(
                            "h-[18px] px-1.5 text-xs",
                            statusBadgeClass(statusMeta.tone)
                          )}
                        >
                          {statusMeta.label}
                        </Badge>
                        {step.is_mock ? (
                          <Badge
                            variant="outline"
                            className="h-[18px] border-amber-200 bg-amber-50 px-1.5 text-xs text-amber-800"
                          >
                            Mock
                          </Badge>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                        {step.retries > 0 ? (
                          <span className="inline-flex items-center gap-0.5">
                            <RotateCw className="size-3" aria-hidden="true" />
                            {step.retries} {step.retries === 1 ? "retry" : "retries"}
                          </span>
                        ) : null}
                        {typeof step.duration_ms === "number" ? (
                          <span className="font-mono">
                            {Math.round(step.duration_ms)} ms
                          </span>
                        ) : null}
                        {hasDetails ? (
                          stepOpen ? (
                            <ChevronDown className="size-3" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="size-3" aria-hidden="true" />
                          )
                        ) : null}
                      </div>
                    </button>

                    {hasDetails && stepOpen ? (
                      <div className="space-y-2 border-t border-border px-2.5 py-2 text-xs">
                        {step.error ? (
                          <div
                            role="alert"
                            className="rounded border border-red-200 bg-red-50 px-2 py-1.5 text-red-700"
                          >
                            {step.error}
                          </div>
                        ) : null}

                        {argEntries.length > 0 ? (
                          <div>
                            <p className="mb-1 font-medium text-muted-foreground">
                              Arguments
                            </p>
                            <dl className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                              {argEntries.map(([key, value]) => (
                                <div key={key} className="min-w-0">
                                  <dt className="text-muted-foreground">{key}</dt>
                                  <dd className="break-words font-mono text-foreground">
                                    {value}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          </div>
                        ) : null}

                        {resultEntries.length > 0 ? (
                          <div>
                            <p className="mb-1 font-medium text-muted-foreground">
                              Result summary
                            </p>
                            <dl className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                              {resultEntries.map(([key, value]) => (
                                <div key={key} className="min-w-0">
                                  <dt className="text-muted-foreground">{key}</dt>
                                  <dd className="break-words font-mono text-foreground">
                                    {value}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          </div>
                        ) : null}

                        {step.provider ? (
                          <p className="text-muted-foreground">
                            Provider:{" "}
                            <span className="font-mono text-foreground">
                              {step.provider}
                            </span>
                            {step.is_mock
                              ? " (simulated — no external call executed)"
                              : ""}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}
