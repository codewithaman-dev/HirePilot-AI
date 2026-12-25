import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import {
  buildCandidateComparisonData,
  buildMatchesQueryString,
  exportJobMatches,
  filterAndSortMatches,
  getJobMatches,
  getMatchDetail,
  getWeightPercentagesTotal,
  matchingQueryKeys,
  runJobMatching,
  toggleComparisonSelection,
  toNormalizedScoringWeights,
  toWeightPercentages,
} from "@/lib/matching-api";
import type { CandidateMatchItem } from "@/lib/phase4-types";

const ORG_ID = "11111111-1111-1111-1111-111111111111";
const JOB_ID = "22222222-2222-2222-2222-222222222222";
const MATCH_1_ID = "33333333-3333-3333-3333-333333333331";
const MATCH_2_ID = "33333333-3333-3333-3333-333333333332";
const MATCH_3_ID = "33333333-3333-3333-3333-333333333333";
const CAND_1_ID = "44444444-4444-4444-4444-444444444441";
const CAND_2_ID = "44444444-4444-4444-4444-444444444442";
const CAND_3_ID = "44444444-4444-4444-4444-444444444443";

function makeMatch(
  overrides: Partial<CandidateMatchItem> & { id: string; candidate_id: string }
): CandidateMatchItem {
  return {
    organization_id: ORG_ID,
    job_id: JOB_ID,
    candidate_name: "Elena Rostova",
    candidate_title: "Staff Backend Engineer",
    candidate_email: "elena@example.com",
    candidate_location: "Seattle, WA",
    years_experience: 8,
    pipeline_stage: "parsed",
    overall_score: 84.5,
    scoring_version: "v1.0",
    model_version: "deterministic-rubric-v1.0",
    required_skills_matched: ["Python", "FastAPI", "PostgreSQL"],
    missing_required_skills: ["Kubernetes"],
    preferred_skills_matched: ["Redis"],
    experience_evidence: ["8.0 years documented vs 5.0 years required"],
    strengths: ["Strong Python and FastAPI API delivery"],
    gaps: ["Missing required skill evidence: Kubernetes"],
    explanation:
      "Matched 3/4 required skills and exceeded minimum experience requirements.",
    limitations:
      "Score reflects deterministic rubric evidence alignment, not hiring probability. Recruiters retain full hiring responsibility.",
    evidence_citations: [
      {
        source: "Work History: Orbital Systems",
        snippet: "Built high-throughput FastAPI microservices on PostgreSQL.",
        criterion: "required_skills",
      },
    ],
    rubric_breakdown: [
      {
        criterion: "required_skills",
        weight: 0.35,
        raw_score: 75,
        weighted_points: 26.25,
        rationale: "3 of 4 required skills verified in profile/resume.",
      },
      {
        criterion: "relevant_experience",
        weight: 0.25,
        raw_score: 95,
        weighted_points: 23.75,
        rationale: "Exceeds 5-year threshold.",
      },
      {
        criterion: "project_evidence",
        weight: 0.15,
        raw_score: 80,
        weighted_points: 12,
        rationale: "Relevant distributed systems project evidence.",
      },
      {
        criterion: "education",
        weight: 0.1,
        raw_score: 90,
        weighted_points: 9,
        rationale: "B.S. in Computer Science documented.",
      },
      {
        criterion: "preferred_skills",
        weight: 0.1,
        raw_score: 85,
        weighted_points: 8.5,
        rationale: "Redis verified.",
      },
      {
        criterion: "semantic_similarity",
        weight: 0.05,
        raw_score: 100,
        weighted_points: 5,
        rationale: "Strong token alignment with job rubric.",
      },
    ],
    semantic_similarity: 0.64,
    weights_snapshot: {
      required_skills: 0.35,
      relevant_experience: 0.25,
      project_evidence: 0.15,
      education: 0.1,
      preferred_skills: 0.1,
      semantic_similarity: 0.05,
    },
    matched_at: "2026-12-20T12:00:00Z",
    created_at: "2026-12-20T12:00:00Z",
    updated_at: "2026-12-20T12:00:00Z",
    ...overrides,
  };
}

describe("Phase 4 matching API client, weights helpers, filtering, and comparison", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("converts and normalizes configurable scoring weights cleanly to 100%", () => {
    const defaults = toWeightPercentages(undefined);
    expect(defaults).toEqual({
      required_skills: 35,
      relevant_experience: 25,
      project_evidence: 15,
      education: 10,
      preferred_skills: 10,
      semantic_similarity: 5,
    });
    expect(getWeightPercentagesTotal(defaults)).toBe(100);

    const normalized = toNormalizedScoringWeights({
      required_skills: 70,
      relevant_experience: 50,
      project_evidence: 30,
      education: 20,
      preferred_skills: 20,
      semantic_similarity: 10,
    });
    const sum = Object.values(normalized).reduce((acc, value) => acc + value, 0);
    expect(sum).toBeCloseTo(1, 5);
    expect(normalized.required_skills).toBeCloseTo(0.35, 5);
    expect(normalized.semantic_similarity).toBeCloseTo(0.05, 5);

    const fallback = toNormalizedScoringWeights({
      required_skills: 0,
      relevant_experience: 0,
      project_evidence: 0,
      education: 0,
      preferred_skills: 0,
      semantic_similarity: 0,
    });
    expect(fallback.required_skills).toBe(0.35);
  });

  it("builds match query strings and filters/sorts matches deterministically", () => {
    const qs = buildMatchesQueryString({
      minScore: 70,
      skill: "FastAPI",
      search: "elena",
      sortBy: "matched_at",
      sortOrder: "desc",
    });
    const params = new URLSearchParams(qs);
    expect(params.get("min_score")).toBe("70");
    expect(params.get("skill")).toBe("FastAPI");
    expect(params.get("search")).toBe("elena");
    expect(params.get("sort_by")).toBe("matched_at");
    expect(params.get("sort_order")).toBe("desc");

    const m1 = makeMatch({
      id: MATCH_1_ID,
      candidate_id: CAND_1_ID,
      candidate_name: "Elena Rostova",
      overall_score: 88,
      required_skills_matched: ["Python", "FastAPI"],
      matched_at: "2026-12-20T10:00:00Z",
    });
    const m2 = makeMatch({
      id: MATCH_2_ID,
      candidate_id: CAND_2_ID,
      candidate_name: "Marcus Vance",
      overall_score: 64,
      required_skills_matched: ["Python"],
      missing_required_skills: ["FastAPI"],
      preferred_skills_matched: [],
      matched_at: "2026-12-20T11:00:00Z",
    });
    const m3 = makeMatch({
      id: MATCH_3_ID,
      candidate_id: CAND_3_ID,
      candidate_name: "Priya Nair",
      overall_score: 92,
      required_skills_matched: ["Python", "FastAPI", "PostgreSQL"],
      matched_at: "2026-12-20T09:00:00Z",
    });

    const filtered = filterAndSortMatches([m1, m2, m3], {
      minScore: 75,
      skill: "fastapi",
      sortBy: "overall_score",
      sortOrder: "desc",
    });
    expect(filtered.map((item) => item.candidate_name)).toEqual([
      "Priya Nair",
      "Elena Rostova",
    ]);

    const sortedByDate = filterAndSortMatches([m1, m2, m3], {
      sortBy: "matched_at",
      sortOrder: "desc",
    });
    expect(sortedByDate.map((item) => item.candidate_name)).toEqual([
      "Marcus Vance",
      "Elena Rostova",
      "Priya Nair",
    ]);
  });

  it("manages 2-3 candidate comparison selection and builds side-by-side matrix", () => {
    let selected: string[] = [];
    selected = toggleComparisonSelection(selected, CAND_1_ID).nextIds;
    selected = toggleComparisonSelection(selected, CAND_2_ID).nextIds;
    selected = toggleComparisonSelection(selected, CAND_3_ID).nextIds;
    expect(selected).toEqual([CAND_1_ID, CAND_2_ID, CAND_3_ID]);

    const fourth = toggleComparisonSelection(selected, "cand-4");
    expect(fourth.limitReached).toBe(true);
    expect(fourth.nextIds).toEqual([CAND_1_ID, CAND_2_ID, CAND_3_ID]);

    const deselected = toggleComparisonSelection(selected, CAND_2_ID);
    expect(deselected.limitReached).toBe(false);
    expect(deselected.nextIds).toEqual([CAND_1_ID, CAND_3_ID]);

    const m1 = makeMatch({
      id: MATCH_1_ID,
      candidate_id: CAND_1_ID,
      candidate_name: "Elena Rostova",
      overall_score: 84.5,
      required_skills_matched: ["Python", "FastAPI"],
      missing_required_skills: ["Kubernetes"],
    });
    const m3 = makeMatch({
      id: MATCH_3_ID,
      candidate_id: CAND_3_ID,
      candidate_name: "Priya Nair",
      overall_score: 91,
      required_skills_matched: ["Python", "FastAPI", "Kubernetes"],
      missing_required_skills: [],
      rubric_breakdown: [
        {
          criterion: "required_skills",
          weight: 0.35,
          raw_score: 100,
          weighted_points: 35,
          rationale: "All required skills verified.",
        },
      ],
    });

    const comparison = buildCandidateComparisonData([m1, m3]);
    expect(comparison.candidates).toHaveLength(2);
    const reqSkillsRow = comparison.rubricRows.find(
      (row) => row.criterion === "required_skills"
    );
    expect(reqSkillsRow?.highestRawScore).toBe(100);
    expect(
      comparison.requiredSkillsMatrix.find((s) => s.skill === "Kubernetes")
        ?.statuses
    ).toEqual({
      [CAND_1_ID]: "missing",
      [CAND_3_ID]: "matched",
    });
  });

  it("calls matching list, run, detail, and authenticated export endpoints", async () => {
    expect(matchingQueryKeys.jobMatches(ORG_ID, JOB_ID, { minScore: 70 })).toEqual([
      "matching",
      "job",
      ORG_ID,
      JOB_ID,
      { minScore: 70 },
    ]);

    const sampleMatch = makeMatch({
      id: MATCH_1_ID,
      candidate_id: CAND_1_ID,
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            job: {
              id: JOB_ID,
              organization_id: ORG_ID,
              title: "Senior Backend Engineer",
              status: "open",
              required_skills: ["Python", "FastAPI"],
              preferred_skills: ["Redis"],
              match_count: 1,
            },
            matches: [sampleMatch],
            total: 1,
            scoring_version: "v1.0",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            job_id: JOB_ID,
            scoring_version: "v1.0",
            model_version: "deterministic-rubric-v1.0",
            weights_used: {
              required_skills: 0.4,
              relevant_experience: 0.2,
              project_evidence: 0.15,
              education: 0.1,
              preferred_skills: 0.1,
              semantic_similarity: 0.05,
            },
            matched_count: 1,
            generated_at: "2026-12-20T12:15:00Z",
            matches: [sampleMatch],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(sampleMatch), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response("candidate_name,overall_score\nElena Rostova,84.5\n", {
          status: 200,
          headers: {
            "Content-Type": "text/csv",
            "Content-Disposition": 'attachment; filename="backend-matches.csv"',
          },
        })
      );

    vi.stubGlobal("fetch", fetchMock);

    const listRes = await getJobMatches(JOB_ID, {
      minScore: 60,
      skill: "Python",
      organizationId: ORG_ID,
      accessToken: "token-123",
    });
    expect(listRes.total).toBe(1);
    expect(listRes.matches[0].candidate_name).toBe("Elena Rostova");
    expect(fetchMock.mock.calls[0][0]).toContain(
      `/api/v1/matching/jobs/${JOB_ID}?`
    );

    const runRes = await runJobMatching(
      JOB_ID,
      {
        refresh: true,
        weights: {
          required_skills: 0.4,
          relevant_experience: 0.2,
          project_evidence: 0.15,
          education: 0.1,
          preferred_skills: 0.1,
          semantic_similarity: 0.05,
        },
      },
      ORG_ID,
      { accessToken: "token-123" }
    );
    expect(runRes.matched_count).toBe(1);
    expect(fetchMock.mock.calls[1][0]).toContain(
      `/api/v1/matching/jobs/${JOB_ID}/run`
    );

    const detailRes = await getMatchDetail(MATCH_1_ID, ORG_ID, {
      accessToken: "token-123",
    });
    expect(detailRes.id).toBe(MATCH_1_ID);
    expect(fetchMock.mock.calls[2][0]).toContain(
      `/api/v1/matching/${MATCH_1_ID}`
    );

    const exportRes = await exportJobMatches(
      JOB_ID,
      "csv",
      { minScore: 60 },
      { organizationId: ORG_ID, accessToken: "token-123", triggerDownload: false }
    );
    expect(exportRes.filename).toBe("backend-matches.csv");
    expect(exportRes.contentType).toContain("text/csv");
    expect(fetchMock.mock.calls[3][0]).toContain(
      `/api/v1/matching/jobs/${JOB_ID}/export?`
    );
    expect(fetchMock.mock.calls[3][0]).toContain("format=csv");
  });

  it("throws ApiError 401 when exporting without authentication", async () => {
    await expect(
      exportJobMatches(JOB_ID, "json", {}, { triggerDownload: false })
    ).rejects.toBeInstanceOf(ApiError);
  });
});
