// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CandidateComparisonDialog } from "@/components/matching/candidate-comparison-dialog";
import type { CandidateMatchItem } from "@/lib/phase4-types";

function makeCandidate(id: string, name: string): CandidateMatchItem {
  return {
    id: `match-${id}`,
    organization_id: "org-1",
    job_id: "job-1",
    candidate_id: id,
    candidate_name: name,
    candidate_title: "Staff Engineer",
    overall_score: 84,
    skill_score: 85,
    experience_score: 82,
    education_score: 80,
    matched_skills: ["TypeScript"],
    missing_skills: [],
    required_skills_matched: ["TypeScript"],
    missing_required_skills: [],
    preferred_skills_matched: [],
    experience_evidence: ["Built distributed systems"],
    strengths: ["Strong backend"],
    gaps: [],
    rubric_breakdown: [],
    matched_at: "2026-06-01T10:00:00Z",
    scoring_weights: {
      required_skills: 0.4,
      preferred_skills: 0.15,
      experience: 0.25,
      education: 0.1,
      semantic: 0.1,
    },
  } as unknown as CandidateMatchItem;
}

describe("CandidateComparisonDialog responsive layout", () => {
  it("uses responsive Tailwind grid classes instead of inline gridTemplateColumns for 3 candidates", () => {
    render(
      <CandidateComparisonDialog
        open
        onOpenChange={vi.fn()}
        jobTitle="Staff Engineer"
        candidates={[
          makeCandidate("c1", "Alice"),
          makeCandidate("c2", "Bob"),
          makeCandidate("c3", "Carol"),
        ]}
      />
    );

    const section = screen.getByText("Experience, strengths, and gaps").closest("section");
    const grid = section?.querySelector(".grid");
    expect(grid?.className).toContain("grid-cols-1");
    expect(grid?.className).toContain("md:grid-cols-2");
    expect(grid?.className).toContain("lg:grid-cols-3");
    expect(grid?.getAttribute("style")).toBeNull();
  });
});
