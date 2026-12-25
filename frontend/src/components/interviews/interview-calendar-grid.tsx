"use client";

import { useMemo } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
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

  const monthAgendaDays = useMemo(() => {
    const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, "0")}-`;
    return [...interviewsByDay.entries()]
      .filter(([isoDate]) => isoDate.startsWith(monthPrefix))
      .sort(([a], [b]) => a.localeCompare(b));
  }, [interviewsByDay, year, monthIndex]);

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
      className="overflow-hidden rounded-xl border border-border bg-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold text-foreground">{monthLabel}</h2>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={goToday}
            className="text-xs"
          >
            Today
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={goPrev}
            aria-label="Previous month"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={goNext}
            aria-label="Next month"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Mobile agenda list (no horizontal scroll on narrow phones) */}
      <div className="p-3 md:hidden">
        {monthAgendaDays.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-background px-4 py-8 text-center">
            <CalendarDays
              className="mx-auto mb-2 size-5 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-foreground">
              No interviews in {monthLabel}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Switch months or schedule a new interview session.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {monthAgendaDays.map(([isoDate, dayItems]) => {
              const dateObj = new Date(`${isoDate}T12:00:00`);
              const dayHeading = new Intl.DateTimeFormat("en-US", {
                weekday: "short",
                month: "short",
                day: "numeric",
              }).format(dateObj);

              return (
                <div key={isoDate} className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-foreground">
                      {dayHeading}
                    </h3>
                    {onSelectDay ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onSelectDay(isoDate)}
                        className="text-xs text-hp-accent-text"
                      >
                        + Add
                      </Button>
                    ) : null}
                  </div>
                  <ul className="space-y-2">
                    {dayItems.map((item) => {
                      const meta = getInterviewStatusMeta(item.status);
                      const time = new Intl.DateTimeFormat("en-US", {
                        timeZone: item.timezone || "UTC",
                        hour: "numeric",
                        minute: "2-digit",
                      }).format(new Date(item.scheduled_start));

                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => onSelectInterview(item)}
                            className="flex min-h-11 w-full items-start justify-between gap-3 rounded-lg border border-border bg-background p-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <p className="truncate text-sm font-medium text-foreground">
                                {item.candidate_name ?? "Candidate"}
                              </p>
                              <p className="truncate text-xs text-muted-foreground">
                                <span className="tabular-nums">{time}</span>{" "}
                                &middot; {item.timezone || "UTC"}
                              </p>
                            </div>
                            <Badge variant="outline" className={meta.className}>
                              {meta.label}
                            </Badge>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Desktop / tablet month grid */}
      <div className="hidden overflow-x-auto md:block">
        <div className="min-w-[640px]">
          <div className="grid grid-cols-7 border-b border-border bg-background">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="px-2 py-2 text-center text-xs font-semibold text-muted-foreground"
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
                    "min-h-[104px] border-b border-r border-border p-1.5 align-top transition-colors last:border-r-0",
                    cell.inCurrentMonth ? "bg-card" : "bg-background/70",
                    onSelectDay && "cursor-pointer hover:bg-background"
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
                          "inline-flex size-7 items-center justify-center rounded-full text-xs font-medium tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          cell.isToday
                            ? "bg-hp-accent text-white"
                            : cell.inCurrentMonth
                              ? "text-foreground hover:bg-muted"
                              : "text-muted-foreground hover:bg-muted"
                        )}
                      >
                        {cell.date.getDate()}
                      </button>
                    ) : (
                      <span
                        className={cn(
                          "inline-flex size-7 items-center justify-center rounded-full text-xs font-medium tabular-nums",
                          cell.isToday
                            ? "bg-hp-accent text-white"
                            : cell.inCurrentMonth
                              ? "text-foreground"
                              : "text-muted-foreground"
                        )}
                      >
                        {cell.date.getDate()}
                      </span>
                    )}
                    {dayItems.length > 0 ? (
                      <span className="text-xs font-medium text-muted-foreground tabular-nums">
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
                            "block w-full truncate rounded border px-1.5 py-0.5 text-left text-xs font-medium transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
                      <p className="px-1 text-xs font-medium text-muted-foreground tabular-nums">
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
