// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { InterviewCalendarGrid } from "@/components/interviews/interview-calendar-grid";
import type { InterviewEventItem } from "@/lib/phase6-types";

const MOCK_INTERVIEW: InterviewEventItem = {
  id: "int-1",
  organization_id: "org-1",
  candidate_id: "cand-1",
  candidate_name: "Grace Hopper",
  job_id: "job-1",
  job_title: "Principal Engineer",
  scheduled_start: "2026-06-15T15:00:00Z",
  scheduled_end: "2026-06-15T16:00:00Z",
  timezone: "UTC",
  interview_type: "technical",
  status: "scheduled",
  calendar_provider: "demo_calendar",
  is_demo_event: false,
  created_at: "2026-06-01T10:00:00Z",
  updated_at: "2026-06-01T10:00:00Z",
};

describe("InterviewCalendarGrid responsive layouts", () => {
  it("renders a mobile agenda view (md:hidden) alongside the desktop grid (hidden md:block)", () => {
    const { container } = render(
      <InterviewCalendarGrid
        year={2026}
        monthIndex={5}
        interviews={[MOCK_INTERVIEW]}
        onChangeMonth={vi.fn()}
        onSelectInterview={vi.fn()}
        onSelectDay={vi.fn()}
      />
    );

    expect(container.querySelector(".md\\:hidden")).toBeInTheDocument();
    expect(container.querySelector(".hidden.overflow-x-auto.md\\:block")).toBeInTheDocument();
    expect(screen.getAllByText(/Grace Hopper/).length).toBeGreaterThanOrEqual(2);
  });
});
