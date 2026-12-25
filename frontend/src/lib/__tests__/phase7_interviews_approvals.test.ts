import { afterEach, describe, expect, it, vi } from "vitest";

import {
  decideApproval,
  formatDateInTimezone,
  getApprovalDetail,
  getApprovalStatusMeta,
  getExpiryMeta,
  isApprovalDemoOrMock,
} from "@/lib/approvals-api";
import {
  buildMonthGrid,
  checkInterviewConflicts,
  getInterviewStatusMeta,
  toLocalDateKey,
} from "@/lib/interviews-api";
import {
  approvalDetailResponseSchema,
  approvalRequestItemSchema,
  interviewConflictCheckResponseSchema,
  interviewEventItemSchema,
} from "@/lib/phase6-types";

describe("Phase 7 Zod schemas", () => {
  it("parses expired and failed approval items with execution metadata and audit history", () => {
    const failed = approvalRequestItemSchema.parse({
      id: "appr-1",
      organization_id: "org-1",
      action_type: "create_interview",
      target_entity_type: "candidate",
      target_entity_id: "cand-1",
      target_label: "Asha Rao",
      job_id: "job-1",
      job_title: "Backend Engineer",
      recipient: "asha@example.com",
      proposed_start: "2026-12-28T10:00:00Z",
      proposed_end: "2026-12-28T10:45:00Z",
      expires_at: "2026-12-23T10:00:00Z",
      payload_hash: "abc123",
      status: "failed",
      execution_error: "Calendar provider returned 502",
      execution_result: { is_mock: false, provider: "google_calendar" },
      audit_history: [
        {
          id: "aud-1",
          action: "approval.execution_failed",
          actor_id: "user-1",
          actor_type: "user",
          details: { reason: "502" },
          created_at: "2026-12-22T12:00:00Z",
        },
      ],
    });

    expect(failed.status).toBe("failed");
    expect(failed.execution_error).toContain("502");
    expect(failed.audit_history).toHaveLength(1);

    const expired = approvalDetailResponseSchema.parse({
      approval: {
        id: "appr-2",
        organization_id: "org-1",
        action_type: "send_email",
        target_entity_type: "candidate",
        status: "expired",
      },
      audit_history: [{ action: "approval.expired" }],
    });
    expect(expired.status).toBe("expired");
    expect(expired.audit_history[0]?.action).toBe("approval.expired");
  });

  it("parses interviews with timezone, provider, demo flag, and conflict response", () => {
    const interview = interviewEventItemSchema.parse({
      id: "iv-1",
      organization_id: "org-1",
      candidate_id: "cand-1",
      scheduled_start: "2026-12-28T10:00:00Z",
      scheduled_end: "2026-12-28T10:45:00Z",
      timezone: "Asia/Kolkata",
      interviewer_name: "Jordan Patel",
      interviewer_email: "jordan@company.com",
      calendar_provider: "demo_calendar",
      is_demo_event: true,
      status: "scheduled",
    });

    expect(interview.timezone).toBe("Asia/Kolkata");
    expect(interview.is_demo_event).toBe(true);
    expect(interview.calendar_provider).toBe("demo_calendar");

    const conflicts = interviewConflictCheckResponseSchema.parse({
      has_conflicts: true,
      conflicts: [
        {
          id: "iv-2",
          candidate_name: "Devon Lee",
          scheduled_start: "2026-12-28T10:15:00Z",
          scheduled_end: "2026-12-28T11:00:00Z",
          interview_type: "technical",
        },
      ],
    });
    expect(conflicts.has_conflicts).toBe(true);
    expect(conflicts.conflicts[0]?.interview_type).toBe("technical");
  });
});

describe("Phase 7 helpers", () => {
  it("formats dates in IANA timezone with safe UTC fallback", () => {
    const formatted = formatDateInTimezone(
      "2026-12-28T10:00:00Z",
      "Asia/Kolkata"
    );
    expect(formatted).toContain("3:30");

    const fallback = formatDateInTimezone(
      "2026-12-28T10:00:00Z",
      "Invalid/Timezone"
    );
    expect(fallback).toContain("10:00");
  });

  it("computes expiry metadata, status badges, and demo/mock detection", () => {
    const now = new Date("2026-12-22T12:00:00Z").getTime();
    expect(getExpiryMeta("2026-12-22T12:30:00Z", "pending", now)).toEqual({
      label: "Expires in 30m",
      isExpired: false,
      isUrgent: true,
    });
    expect(getExpiryMeta("2026-12-22T11:00:00Z", "pending", now)?.isExpired).toBe(
      true
    );
    expect(getExpiryMeta("2026-12-23T12:00:00Z", "executed", now)).toBeNull();

    expect(getApprovalStatusMeta("expired").label).toBe("Expired");
    expect(getApprovalStatusMeta("failed").label).toBe("Failed");
    expect(getInterviewStatusMeta("no_show").label).toBe("No show");

    expect(
      isApprovalDemoOrMock({
        is_mock_provider: true,
        provider: "mock_email",
        execution_result: {},
        payload: {},
      })
    ).toBe(true);
    expect(
      isApprovalDemoOrMock({
        is_mock_provider: false,
        provider: "google_calendar",
        execution_result: { is_demo_event: true },
        payload: {},
      })
    ).toBe(true);
  });

  it("builds a complete Sunday-first calendar month grid", () => {
    const grid = buildMonthGrid(2026, 11, new Date(2026, 11, 22)); // December 2026
    expect(grid.length === 35 || grid.length === 42).toBe(true);
    expect(grid[0]?.date.getDay()).toBe(0);
    expect(grid.some((day) => day.isToday && day.isoDate === toLocalDateKey(new Date(2026, 11, 22)))).toBe(true);
  });
});

describe("Phase 7 API wrappers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls approval detail, rejection decision, and conflict check endpoints", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            approval: {
              id: "appr-1",
              organization_id: "org-1",
              action_type: "create_interview",
              target_entity_type: "candidate",
              status: "pending",
            },
            audit_history: [{ action: "approval.created" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "appr-1",
            organization_id: "org-1",
            action_type: "create_interview",
            target_entity_type: "candidate",
            status: "rejected",
            rejection_reason: "Slot unavailable",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ has_conflicts: false, conflicts: [] }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    const detail = await getApprovalDetail("appr-1", {
      accessToken: "jwt-1",
      organizationId: "org-1",
    });
    expect(detail.audit_history).toHaveLength(1);

    const rejected = await decideApproval(
      "appr-1",
      {
        decision: "rejected",
        rejection_reason: "Slot unavailable",
        review_notes: "Slot unavailable",
      },
      { accessToken: "jwt-1", organizationId: "org-1" }
    );
    expect(rejected.status).toBe("rejected");

    const conflicts = await checkInterviewConflicts(
      {
        scheduled_start: "2026-12-28T10:00:00Z",
        scheduled_end: "2026-12-28T10:45:00Z",
        timezone: "UTC",
      },
      { accessToken: "jwt-1", organizationId: "org-1" }
    );
    expect(conflicts.has_conflicts).toBe(false);

    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain("/api/v1/approvals/appr-1");
    expect(String(fetchSpy.mock.calls[1]?.[0])).toContain("/api/v1/approvals/appr-1/decision");
    expect(String(fetchSpy.mock.calls[2]?.[0])).toContain("/api/v1/interviews/conflicts");
  });
});
