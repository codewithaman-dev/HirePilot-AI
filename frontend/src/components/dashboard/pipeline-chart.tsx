"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Layers } from "lucide-react";

import { PIPELINE_STAGE_META } from "@/components/dashboard/dashboard-utils";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PIPELINE_STAGES, type PipelineBreakdownItem } from "@/lib/schemas";
import { cn } from "@/lib/utils";

export function PipelineChart({
  breakdown,
}: {
  breakdown: PipelineBreakdownItem[];
}) {
  const [selectedStage, setSelectedStage] = useState<string | null>(null);

  const countMap = new Map<string, number>();
  for (const item of breakdown) {
    countMap.set(item.stage, item.count);
  }

  const normalized = PIPELINE_STAGES.map((stage) => ({
    stage,
    count: countMap.get(stage) ?? 0,
    meta: PIPELINE_STAGE_META[stage] ?? {
      label: stage,
      colorClass: "bg-[#635BFF]",
      badgeVariant: "secondary" as const,
    },
  }));

  const total = normalized.reduce((sum, item) => sum + item.count, 0);
  const maxCount = Math.max(...normalized.map((item) => item.count), 1);

  const activeItem = selectedStage
    ? normalized.find((item) => item.stage === selectedStage) ?? null
    : null;

  return (
    <Card className="h-full">
      <CardHeader className="border-b border-[#E2E8F0]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Candidate Pipeline</CardTitle>
            <CardDescription>
              Real-time stage distribution across active tenant candidates
            </CardDescription>
          </div>
          <Badge variant="secondary">{total} total</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {total === 0 ? (
          <div className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center">
            <Layers className="mx-auto size-5 text-[#667085]" />
            <p className="mt-2 text-sm font-medium text-[#101828]">
              No candidates in pipeline yet
            </p>
            <p className="mt-1 text-xs text-[#667085]">
              Stage counts (new, parsed, matched, interviewing, offer, hired, rejected) appear automatically as candidates enter your workspace.
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-2.5">
              {normalized.map((item, idx) => {
                const pctOfTotal = total > 0 ? Math.round((item.count / total) * 100) : 0;
                const widthPct = Math.max((item.count / maxCount) * 100, item.count > 0 ? 6 : 0);
                const isSelected = selectedStage === item.stage;

                return (
                  <button
                    key={item.stage}
                    type="button"
                    onClick={() =>
                      setSelectedStage(isSelected ? null : item.stage)
                    }
                    className={cn(
                      "w-full cursor-pointer rounded-lg border p-2 text-left transition-colors",
                      isSelected
                        ? "border-[#635BFF]/50 bg-[#635BFF]/5"
                        : "border-transparent hover:bg-[#F8FAFC]"
                    )}
                  >
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-medium text-[#101828]">
                        {item.meta.label}
                      </span>
                      <span className="font-mono text-[#667085]">
                        {item.count} ({pctOfTotal}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${widthPct}%` }}
                        transition={{
                          duration: 0.35,
                          delay: idx * 0.04,
                          ease: "easeOut",
                        }}
                        className={cn("h-full rounded-full", item.meta.colorClass)}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            {activeItem ? (
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#1D2939]">
                <span className="font-semibold text-[#101828]">
                  {activeItem.meta.label}:
                </span>{" "}
                {activeItem.count} candidate{activeItem.count === 1 ? "" : "s"} (
                {total > 0 ? Math.round((activeItem.count / total) * 100) : 0}% of
                tracked pipeline).
              </div>
            ) : (
              <p className="text-[11px] text-[#667085]">
                Click any stage bar to inspect its share of the pipeline.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
