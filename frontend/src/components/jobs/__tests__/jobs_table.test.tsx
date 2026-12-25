// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import type { HTMLAttributes } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("motion/react", () => ({
  motion: {
    div: ({ children, ...props }: HTMLAttributes<HTMLDivElement>) => (
      <div {...props}>{children}</div>
    ),
  },
}));

import { JobsTable } from "@/components/jobs/jobs-table";
import type { JobSummary } from "@/lib/phase4-types";

const SAMPLE_JOB: JobSummary = {
  id: "job-123",
  organization_id: "org-1",
  title: "Senior Backend Engineer",
  department: "Engineering",
  location: "Remote",
  employment_type: "full-time",
  status: "open",
  required_skills: ["Python", "FastAPI", "PostgreSQL", "Docker"],
  preferred_skills: ["Kubernetes"],
  minimum_experience: 5,
  scoring_weights: {
    required_skills: 0.35,
    relevant_experience: 0.2,
    project_evidence: 0.15,
    education: 0.1,
    preferred_skills: 0.1,
    semantic_similarity: 0.1,
  },
  ai_analyzed_at: "2026-12-01T00:00:00Z",
  match_count: 4,
  created_at: "2026-11-20T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};

describe("JobsTable", () => {
  it("renders direct /jobs/[id] links and /matching CTAs for both mobile cards and desktop table", () => {
    render(
      <JobsTable
        items={[SAMPLE_JOB]}
        total={1}
        page={1}
        pageSize={20}
        totalPages={1}
        canWrite={true}
        canDelete={true}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        onViewJob={vi.fn()}
        onEditJob={vi.fn()}
        onRequestArchive={vi.fn()}
        onRequestDelete={vi.fn()}
      />
    );

    const titleLinks = screen.getAllByRole("link", {
      name: "Senior Backend Engineer",
    });
    expect(titleLinks.length).toBe(2);
    for (const link of titleLinks) {
      expect(link).toHaveAttribute("href", "/jobs/job-123");
    }

    const matchLinks = screen.getAllByRole("link", { name: "Match" });
    expect(matchLinks.length).toBe(2);
    for (const link of matchLinks) {
      expect(link).toHaveAttribute("href", "/matching?jobId=job-123");
    }
  });
});
