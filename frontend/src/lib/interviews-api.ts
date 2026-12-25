import { apiRequest } from "@/lib/api";
import type { AuthScopeOptions } from "@/lib/approvals-api";
import {
  interviewConflictCheckResponseSchema,
  interviewDeleteResponseSchema,
  interviewEventItemSchema,
  interviewListResponseSchema,
  type InterviewConflictCheckResponse,
  type InterviewEventItem,
  type InterviewListResponse,
  type InterviewStatus,
  type InterviewType,
} from "@/lib/phase6-types";

export function listInterviews(
  params: { status?: InterviewStatus | "all"; page?: number; pageSize?: number },
  options: AuthScopeOptions = {}
): Promise<InterviewListResponse> {
  const qs = new URLSearchParams();
  if (params.status && params.status !== "all") qs.set("status", params.status);
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("page_size", String(params.pageSize));
  const query = qs.toString();
  return apiRequest(
    query ? `/api/v1/interviews?${query}` : "/api/v1/interviews",
    {
      schema: interviewListResponseSchema,
      organizationId: options.organizationId,
      accessToken: options.accessToken,
      signal: options.signal,
    }
  );
}

export function createInterview(
  body: {
    candidate_id: string;
    job_id?: string | null;
    approval_request_id?: string | null;
    scheduled_start: string;
    scheduled_end: string;
    timezone?: string;
    interview_type: InterviewType;
    interviewer_name?: string | null;
    interviewer_email?: string | null;
    meeting_link?: string | null;
    notes?: string | null;
    allow_conflicts?: boolean;
  },
  options: AuthScopeOptions = {}
): Promise<InterviewEventItem> {
  return apiRequest("/api/v1/interviews", {
    method: "POST",
    body,
    schema: interviewEventItemSchema,
    organizationId: options.organizationId,
    accessToken: options.accessToken,
  });
}

export function updateInterview(
  interviewId: string,
  body: {
    scheduled_start?: string;
    scheduled_end?: string;
    timezone?: string;
    interview_type?: InterviewType;
    interviewer_name?: string | null;
    interviewer_email?: string | null;
    meeting_link?: string | null;
    status?: InterviewStatus;
    notes?: string | null;
    allow_conflicts?: boolean;
  },
  options: AuthScopeOptions = {}
): Promise<InterviewEventItem> {
  return apiRequest(`/api/v1/interviews/${encodeURIComponent(interviewId)}`, {
    method: "PATCH",
    body,
    schema: interviewEventItemSchema,
    organizationId: options.organizationId,
    accessToken: options.accessToken,
  });
}

export function deleteInterview(
  interviewId: string,
  options: AuthScopeOptions = {}
): Promise<{ deleted: boolean; id: string }> {
  return apiRequest(`/api/v1/interviews/${encodeURIComponent(interviewId)}`, {
    method: "DELETE",
    schema: interviewDeleteResponseSchema,
    organizationId: options.organizationId,
    accessToken: options.accessToken,
  });
}

export function checkInterviewConflicts(
  body: {
    scheduled_start: string;
    scheduled_end: string;
    exclude_interview_id?: string | null;
    candidate_id?: string | null;
    interviewer_email?: string | null;
    timezone?: string;
  },
  options: AuthScopeOptions = {}
): Promise<InterviewConflictCheckResponse> {
  return apiRequest("/api/v1/interviews/conflicts", {
    method: "POST",
    body,
    schema: interviewConflictCheckResponseSchema,
    organizationId: options.organizationId,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

export function getInterviewStatusMeta(status: InterviewStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case "scheduled":
      return {
        label: "Scheduled",
        className: "border-[#635BFF]/25 bg-[#635BFF]/10 text-[#635BFF]",
      };
    case "rescheduled":
      return {
        label: "Rescheduled",
        className: "border-amber-200 bg-amber-50 text-amber-800",
      };
    case "completed":
      return {
        label: "Completed",
        className: "border-[#14B8A6]/30 bg-[#14B8A6]/10 text-[#0F766E]",
      };
    case "cancelled":
      return {
        label: "Cancelled",
        className: "border-[#E2E8F0] bg-[#F1F5F9] text-[#475467]",
      };
    case "no_show":
      return {
        label: "No show",
        className: "border-red-200 bg-red-50 text-red-700",
      };
  }
}

export interface CalendarGridDay {
  date: Date;
  isoDate: string; // YYYY-MM-DD (local date key)
  inCurrentMonth: boolean;
  isToday: boolean;
}

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Generates a 35- or 42-cell Sunday-first month calendar grid.
 */
export function buildMonthGrid(
  year: number,
  monthIndex: number,
  today = new Date()
): CalendarGridDay[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const startDayOfWeek = firstOfMonth.getDay();
  const gridStart = new Date(year, monthIndex, 1 - startDayOfWeek);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = startDayOfWeek + daysInMonth > 35 ? 42 : 35;
  const todayKey = toLocalDateKey(today);

  const cells: CalendarGridDay[] = [];
  for (let i = 0; i < totalCells; i++) {
    const cellDate = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + i
    );
    const isoDate = toLocalDateKey(cellDate);
    cells.push({
      date: cellDate,
      isoDate,
      inCurrentMonth: cellDate.getMonth() === monthIndex,
      isToday: isoDate === todayKey,
    });
  }
  return cells;
}

export function toDatetimeLocalValue(isoString: string | null | undefined): string {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
