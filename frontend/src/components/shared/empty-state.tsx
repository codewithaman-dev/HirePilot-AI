"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { motion } from "motion/react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  badge?: string;
  highlights?: { title: string; detail: string }[];
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  badge,
  highlights,
  action,
  className,
}: EmptyStateProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
    >
      <Card className={cn("border-[#E2E8F0] bg-white", className)}>
        <CardContent className="flex flex-col items-start gap-5 py-8 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#635BFF]">
              <Icon className="size-5" aria-hidden="true" />
            </div>
            {badge ? <Badge variant="accent">{badge}</Badge> : null}
          </div>

          <div className="max-w-2xl space-y-1.5">
            <h2 className="text-base font-semibold tracking-tight text-[#101828]">
              {title}
            </h2>
            <p className="text-sm leading-relaxed text-[#667085]">
              {description}
            </p>
          </div>

          {highlights && highlights.length > 0 ? (
            <div className="grid w-full gap-3 pt-1 sm:grid-cols-3">
              {highlights.map((item) => (
                <div
                  key={item.title}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5"
                >
                  <p className="text-xs font-semibold text-[#101828]">
                    {item.title}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#667085]">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          ) : null}

          {action ? <div className="pt-1">{action}</div> : null}
        </CardContent>
      </Card>
    </motion.div>
  );
}
