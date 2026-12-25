"use client";

import { RotateCcw, Scale, SlidersHorizontal } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  getWeightPercentagesTotal,
  toWeightPercentages,
  type ScoringWeightPercentages,
} from "@/lib/matching-api";
import {
  DEFAULT_SCORING_WEIGHTS,
  SCORING_WEIGHT_KEYS,
  SCORING_WEIGHT_LABELS,
  type ScoringWeightKey,
} from "@/lib/phase4-types";
import { cn } from "@/lib/utils";

export interface ScoringWeightsEditorProps {
  weights: ScoringWeightPercentages;
  onChange: (next: ScoringWeightPercentages) => void;
  onNormalize: () => void;
  onReset: () => void;
  onApplyAndRun: () => void;
  canRun: boolean;
  isRunning: boolean;
  hasJob: boolean;
}

export function ScoringWeightsEditor({
  weights,
  onChange,
  onNormalize,
  onReset,
  onApplyAndRun,
  canRun,
  isRunning,
  hasJob,
}: ScoringWeightsEditorProps) {
  const total = getWeightPercentagesTotal(weights);
  const isNormalized = Math.abs(total - 100) <= 0.1;
  const hasPositiveTotal = total > 0;

  function handleFieldChange(key: ScoringWeightKey, rawValue: string) {
    const parsed = rawValue === "" ? 0 : Number(rawValue);
    const safeVal = Number.isFinite(parsed)
      ? Math.min(100, Math.max(0, parsed))
      : 0;
    onChange({
      ...weights,
      [key]: safeVal,
    });
  }

  return (
    <Card className="border-[#E2E8F0] bg-white">
      <CardHeader className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <SlidersHorizontal
              className="size-4 text-[#635BFF]"
              aria-hidden="true"
            />
            <CardTitle className="text-sm font-semibold text-[#101828]">
              Scoring rubric weights
            </CardTitle>
            <Badge
              variant="outline"
              className={cn(
                "tabular-nums",
                isNormalized
                  ? "border-[#14B8A6]/30 bg-[#14B8A6]/10 text-[#0F766E]"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              )}
            >
              Total: {total.toFixed(1)}%
            </Badge>
          </div>
          <p className="text-xs text-[#667085]">
            Adjust how each evidence criterion contributes to the overall score.
            Weights normalize automatically to 100% when matching runs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onNormalize}
            disabled={!hasPositiveTotal || isNormalized}
          >
            <Scale className="size-3.5" aria-hidden="true" />
            Normalize to 100%
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onReset}
            disabled={isRunning}
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Reset 35/25/15/10/10/5
          </Button>
          {canRun ? (
            <Button
              type="button"
              variant="accent"
              size="sm"
              onClick={onApplyAndRun}
              disabled={!hasJob || !hasPositiveTotal || isRunning}
            >
              Apply weights &amp; run
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="pt-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {SCORING_WEIGHT_KEYS.map((key) => {
            const defaultPct = Math.round(DEFAULT_SCORING_WEIGHTS[key] * 100);
            const currentVal = weights[key] ?? 0;
            const effectivePct = hasPositiveTotal
              ? (currentVal / total) * 100
              : defaultPct;
            const inputId = `weight-${key}`;

            return (
              <div
                key={key}
                className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <Label
                    htmlFor={inputId}
                    className="text-xs font-medium text-[#101828]"
                  >
                    {SCORING_WEIGHT_LABELS[key]}
                  </Label>
                  <span className="text-[11px] text-[#667085] tabular-nums">
                    Default {defaultPct}%
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-1.5">
                  <Input
                    id={inputId}
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={String(currentVal)}
                    onChange={(event) =>
                      handleFieldChange(key, event.target.value)
                    }
                    disabled={!canRun || isRunning}
                    className="h-8 bg-white text-right text-sm font-semibold tabular-nums"
                  />
                  <span className="text-xs font-medium text-[#667085]">%</span>
                </div>
                {!isNormalized && hasPositiveTotal ? (
                  <p className="mt-1.5 text-[11px] text-[#667085] tabular-nums">
                    Normalized: {effectivePct.toFixed(1)}%
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>

        {!hasPositiveTotal ? (
          <p className="mt-3 text-xs font-medium text-red-600" role="alert">
            At least one criterion weight must be greater than 0%.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function getDefaultWeightPercentages(): ScoringWeightPercentages {
  return toWeightPercentages(DEFAULT_SCORING_WEIGHTS);
}
