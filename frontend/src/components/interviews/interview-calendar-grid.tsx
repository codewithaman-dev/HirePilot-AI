"use client";

import { useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  buildMonthGrid,
  getInterviewStatusMeta,
  toLocalDateKey,
} from "@/lib/interviews-api";
import type { InterviewEventItem } from "@/lib/phase6-types";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export interface InterviewCalendarGridProps {
  year: number;
  monthIndex: number;
  interviews: readonly InterviewEventItem[];
  onChangeMonth: (year: number, monthIndex: number) => void;
  onSelectInterview: (interview: InterviewEventItem) => void;
  onSelectDay?: (isoDate: string) => void;
}

export function InterviewCalendarGrid({
  year,
  monthIndex,
  interviews,
  onChangeMonth,
  onSelectInterview,
  onSelectDay,
}: InterviewCalendarGridProps) {
  const cells = useMemo(
    () => buildMonthGrid(year, monthIndex),
    [year, monthIndex]
  );

  const interviewsByDay = useMemo(() => {
    const map = new Map<string, InterviewEventItem[]>();
    for (const item of interviews) {
      const start = new Date(item.scheduled_start);
      if (Number.isNaN(start.getTime())) continue;
      const key = toLocalDateKey(start);
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          new Date(a.scheduled_start).getTime() -
          new Date(b.scheduled_start).getTime()
      );
    }
    return map;
  }, [interviews]);

  const monthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, monthIndex, 1));

  const goPrev = () => {
    if (monthIndex === 0) onChangeMonth(year - 1, 11);
    else onChangeMonth(year, monthIndex - 1);
  };

  const goNext = () => {
    if (monthIndex === 11) onChangeMonth(year + 1, 0);
    else onChangeMonth(year, monthIndex + 1);
  };

  const goToday = () => {
    const now = new Date();
    onChangeMonth(now.getFullYear(), now.getMonth());
  };

  return (
    <section
      aria-label="Interview calendar"
      className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-3">
        <h2 className="text-sm font-semibold text-[#101828]">{monthLabel}</h2>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={goToday}
            className="h-8 text-xs"
          >
            Today
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={goPrev}
            aria-label="Previous month"
            className="size-8"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={goNext}
            aria-label="Next month"
            className="size-8"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[680px]">
          <div className="grid grid-cols-7 border-b border-[#E2E8F0] bg-[#F8FAFC]">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="px-2 py-2 text-center text-[11px] font-semibold text-[#667085]"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {cells.map((cell) => {
              const dayItems = interviewsByDay.get(cell.isoDate) ?? [];
              return (
                <div
                  key={cell.isoDate}
                  onClick={() => onSelectDay?.(cell.isoDate)}
                  className={cn(
                    "min-h-[104px] border-b border-r border-[#E2E8F0] p-1.5 align-top transition-colors last:border-r-0",
                    cell.inCurrentMonth ? "bg-white" : "bg-[#F8FAFC]/70",
                    onSelectDay && "cursor-pointer hover:bg-[#F8FAFC]"
                  )}
                >
                  <div className="mb-1 flex items-center justify-between">
                    {onSelectDay ? (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onSelectDay(cell.isoDate);
                        }}
                        aria-label={`Schedule interview on ${cell.isoDate}`}
                        className={cn(
                          "inline-flex size-6 items-center justify-center rounded-full text-xs font-medium tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/40",
                          cell.isToday
                            ? "bg-[#635BFF] text-white"
                            : cell.inCurrentMonth
                              ? "text-[#101828] hover:bg-[#E2E8F0]/70"
                              : "text-[#94A3B8] hover:bg-[#E2E8F0]/70"
                        )}
                      >
                        {cell.date.getDate()}
                      </button>
                    ) : (
                      <span
                        className={cn(
                          "inline-flex size-6 items-center justify-center rounded-full text-xs font-medium tabular-nums",
                          cell.isToday
                            ? "bg-[#635BFF] text-white"
                            : cell.inCurrentMonth
                              ? "text-[#101828]"
                              : "text-[#94A3B8]"
                        )}
                      >
                        {cell.date.getDate()}
                      </span>
                    )}
                    {dayItems.length > 0 ? (
                      <span className="text-[10px] font-medium text-[#667085] tabular-nums">
                        {dayItems.length}
                      </span>
                    ) : null}
                  </div>

                  <div className="space-y-1">
                    {dayItems.slice(0, 3).map((item) => {
                      const meta = getInterviewStatusMeta(item.status);
                      const time = new Intl.DateTimeFormat("en-US", {
                        timeZone: item.timezone || "UTC",
                        hour: "numeric",
                        minute: "2-digit",
                      }).format(new Date(item.scheduled_start));

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            onSelectInterview(item);
                          }}
                          className={cn(
                            "block w-full truncate rounded border px-1.5 py-0.5 text-left text-[10px] font-medium transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/40",
                            meta.className
                          )}
                          title={`${time} ${item.candidate_name ?? "Candidate"} (${meta.label})`}
                        >
                          <span className="tabular-nums">{time}</span>{" "}
                          {item.candidate_name ?? "Candidate"}
                        </button>
                      );
                    })}
                    {dayItems.length > 3 ? (
                      <p className="px-1 text-[10px] font-medium text-[#667085] tabular-nums">
                        +{dayItems.length - 3} more
                      </p>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
