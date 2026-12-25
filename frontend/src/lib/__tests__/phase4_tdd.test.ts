import { describe, expect, it } from "vitest";

import { filterAndSortMatches, getScoreTone } from "@/lib/matching-api";
import {
  normalizeScoringWeights,
  type CandidateMatchItem,
} from "@/lib/phase4-types";

describe("Phase 4 TDD math, filter parity, and UI tone consistency fixes", () => {
  it("M1: normalizeScoringWeights absorbs rounding residual to exact 1.0", () => {
    const normalized = normalizeScoringWeights({
      required_skills: 1,
      relevant_experience: 1,
      project_evidence: 1,
      education: 0,
      preferred_skills: 0,
      semantic_similarity: 0,
    });
    const sum = Object.values(normalized).reduce((acc, val) => acc + val, 0);
    expect(sum).toBe(1);
  });

  it("M2: filterAndSortMatches does not match candidates missing the filtered skill", () => {
    const base: CandidateMatchItem = {
      id: "33333333-3333-3333-3333-333333333331",
      organization_id: "11111111-1111-1111-1111-111111111111",
      job_id: "22222222-2222-2222-2222-222222222222",
      candidate_id: "44444444-4444-4444-4444-444444444441",
      candidate_name: "Test Candidate",
      years_experience: 3,
      pipeline_stage: "parsed",
      overall_score: 62,
      scoring_version: "v1.0",
      required_skills_matched: ["Python"],
      missing_required_skills: ["Kubernetes"],
      preferred_skills_matched: [],
      experience_evidence: [],
      strengths: [],
      gaps: ["Missing Kubernetes"],
      explanation: "Partial match",
      limitations: "Rubric alignment only.",
      evidence_citations: [],
      rubric_breakdown: [],
      weights_snapshot: {
        required_skills: 0.35,
        relevant_experience: 0.25,
        project_evidence: 0.15,
        education: 0.1,
        preferred_skills: 0.1,
        semantic_similarity: 0.05,
      },
      matched_at: "2026-12-20T12:00:00Z",
    };

    const filtered = filterAndSortMatches([base], { skill: "Kubernetes" });
    expect(filtered).toHaveLength(0);

    const matchedFiltered = filterAndSortMatches([base], { skill: "Python" });
    expect(matchedFiltered).toHaveLength(1);
  });

  it("I6: shared score tone uses consistent 80/60 thresholds across dashboard and matching", () => {
    expect(getScoreTone(82.4)).toBe("high");
    expect(getScoreTone(65.0)).toBe("medium");
    expect(getScoreTone(45.0)).toBe("low");
  });
});
