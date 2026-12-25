"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  XCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatDateInTimezone } from "@/lib/approvals-api";
import {
  formatCategoryLabel,
  formatEstimatedCostUsd,
  formatLatencyMs,
  formatPassRatePercent,
  type EvaluationRunDetailResponse,
} from "@/lib/evaluations-api";

export interface EvalRunDetailSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  detail: EvaluationRunDetailResponse | null;
  loading?: boolean;
}

const ALL_CATEGORIES = "__all__";

function EvalRunDetailBody({
  detail,
  loading,
}: {
  detail: EvaluationRunDetailResponse;
  loading: boolean;
}) {
  const [categoryFilter, setCategoryFilter] = useState(ALL_CATEGORIES);
  const [failedOnly, setFailedOnly] = useState(false);
  const [openCaseIds, setOpenCaseIds] = useState<Record<string, boolean>>({});

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const c of detail.cases) {
      if (c.category) set.add(c.category);
    }
    return Array.from(set).sort();
  }, [detail.cases]);

  const filteredCases = useMemo(() => {
    return detail.cases.filter((c) => {
      if (failedOnly && c.passed) return false;
      if (categoryFilter !== ALL_CATEGORIES && c.category !== categoryFilter) {
        return false;
      }
      return true;
    });
  }, [detail.cases, categoryFilter, failedOnly]);

  const toggleCase = (id: string, currentlyOpen: boolean) => {
    setOpenCaseIds((prev) => ({ ...prev, [id]: !currentlyOpen }));
  };

  const run = detail.run;

  return (
    <div className="space-y-4 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge
          variant="outline"
          className={
            run.status === "failed"
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-hp-teal/30 bg-hp-teal-soft text-hp-teal-text"
          }
        >
          {run.status}
        </Badge>
        <Badge variant="secondary" className="font-mono text-xs tabular-nums">
          {run.passed_cases}/{run.total_cases} passed (
          {formatPassRatePercent(run.pass_rate)})
        </Badge>
        {loading ? (
          <Loader2
            className="size-3.5 animate-spin text-muted-foreground"
            aria-hidden="true"
          />
        ) : null}
      </div>

      <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-background p-3.5 text-xs sm:grid-cols-4">
        <div>
          <dt className="text-muted-foreground">Model</dt>
          <dd className="truncate font-mono text-xs text-foreground">
            {run.model_name}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Latency</dt>
          <dd className="font-mono text-xs text-foreground tabular-nums">
            {formatLatencyMs(run.latency_ms)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Est. cost</dt>
          <dd className="text-xs text-foreground">
            {formatEstimatedCostUsd(
              run.estimated_cost_usd,
              run.telemetry_available
            )}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Executed</dt>
          <dd className="text-xs text-foreground">
            {formatDateInTimezone(run.created_at, "UTC")}
          </dd>
        </div>
      </dl>

      {run.report_summary ? (
        <p className="rounded-lg border border-border bg-card px-3 py-2 text-xs leading-relaxed text-muted-foreground">
          {run.report_summary}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger
            size="sm"
            aria-label="Filter cases by category"
            className="h-8 w-auto min-w-[180px] text-xs"
          >
            <SelectValue placeholder="All categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_CATEGORIES}>All categories</SelectItem>
            {categories.map((cat) => (
              <SelectItem key={cat} value={cat}>
                {formatCategoryLabel(cat)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
          <input
            type="checkbox"
            checked={failedOnly}
            onChange={(e) => setFailedOnly(e.target.checked)}
            className="size-3.5 rounded border-border accent-hp-accent"
          />
          Failed cases only
        </label>
      </div>

      {filteredCases.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-background p-6 text-center text-xs text-muted-foreground">
          No cases match the current filters.
        </p>
      ) : (
        <ul className="space-y-2">
          {filteredCases.map((c) => {
            const isOpen = openCaseIds[c.id] ?? !c.passed;
            return (
              <li
                key={c.id}
                className="overflow-hidden rounded-lg border border-border bg-card"
              >
                <button
                  type="button"
                  onClick={() => toggleCase(c.id, isOpen)}
                  aria-expanded={isOpen}
                  className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-left text-xs hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isOpen ? (
                      <ChevronDown
                        className="size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronRight
                        className="size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                    {c.passed ? (
                      <CheckCircle2
                        className="size-3.5 shrink-0 text-hp-teal-text"
                        aria-hidden="true"
                      />
                    ) : (
                      <XCircle
                        className="size-3.5 shrink-0 text-red-600"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate font-medium text-foreground">
                      {c.case_name}
                    </span>
                    {c.category ? (
                      <Badge
                        variant="outline"
                        className="border-border bg-background text-xs text-muted-foreground"
                      >
                        {formatCategoryLabel(c.category)}
                      </Badge>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground tabular-nums">
                    {typeof c.score === "number" ? (
                      <span>score {c.score.toFixed(2)}</span>
                    ) : null}
                    <span>{formatLatencyMs(c.latency_ms)}</span>
                  </div>
                </button>

                {isOpen ? (
                  <div className="space-y-2 border-t border-border bg-background p-3 text-xs">
                    {c.notes ? (
                      <p className="text-foreground">{c.notes}</p>
                    ) : null}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <p className="mb-1 font-medium text-muted-foreground">
                          Expected
                        </p>
                        <pre className="max-h-40 overflow-auto rounded border border-border bg-card p-2 font-mono text-xs text-foreground">
                          {JSON.stringify(c.expected_output, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <p className="mb-1 font-medium text-muted-foreground">Actual</p>
                        <pre className="max-h-40 overflow-auto rounded border border-border bg-card p-2 font-mono text-xs text-foreground">
                          {JSON.stringify(c.actual_output, null, 2)}
                        </pre>
                      </div>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function EvalRunDetailSheet({
  open,
  onOpenChange,
  detail,
  loading = false,
}: EvalRunDetailSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col p-0 sm:max-w-2xl">
        <SheetHeader className="border-b border-border px-5 py-4">
          <SheetTitle className="text-base text-foreground">
            {detail ? formatCategoryLabel(detail.run.suite_name) : "Evaluation run"}
          </SheetTitle>
          <SheetDescription>
            Inspect case-level expected vs actual outputs, scores, and measured
            latency.
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="flex-1 min-h-0">
          {loading && !detail ? (
            <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
              Loading evaluation run...
            </div>
          ) : detail ? (
            <EvalRunDetailBody
              key={detail.run.id}
              detail={detail}
              loading={loading}
            />
          ) : null}
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
