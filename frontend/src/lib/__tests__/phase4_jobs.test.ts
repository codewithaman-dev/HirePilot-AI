import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import {
  analyzeJobDescription,
  archiveJob,
  buildJobsQueryString,
  createJob,
  deleteJob,
  getJob,
  jobFormSchema,
  jobsQueryKeys,
  listJobs,
  parseStringListInput,
  toJobCreatePayload,
  toJobUpdatePayload,
  updateJob,
  type JobFormValues,
} from "@/lib/jobs-api";
import {
  DEFAULT_SCORING_WEIGHTS,
  analyzedJobRequirementsSchema,
  candidateMatchItemSchema,
  jobDeleteResponseSchema,
  jobDetailResponseSchema,
  jobListResponseSchema,
  jobStatusSchema,
  matchListResponseSchema,
  matchRunRequestSchema,
  matchRunResponseSchema,
  normalizeJobStatus,
  normalizeScoringWeights,
  rubricComponentScoreSchema,
  scoringWeightsSchema,
} from "@/lib/phase4-types";

const ORG_ID = "11111111-1111-1111-1111-111111111111";
const JOB_ID = "22222222-2222-2222-2222-222222222222";
const CAND_ID = "33333333-3333-3333-3333-333333333333";
const MATCH_ID = "44444444-4444-4444-4444-444444444444";

describe("Phase 4 jobs & matching schemas, weights validation, and API client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("normalizes job statuses including active -> open alias and validates scoring weights", () => {
    expect(jobStatusSchema.parse("open")).toBe("open");
    expect(jobStatusSchema.parse("archived")).toBe("archived");
    expect(normalizeJobStatus("active")).toBe("open");
    expect(normalizeJobStatus("OPEN")).toBe("open");
    expect(normalizeJobStatus("draft")).toBe("draft");

    const parsedDefault = scoringWeightsSchema.parse({});
    expect(parsedDefault).toEqual(DEFAULT_SCORING_WEIGHTS);

    const normalized = normalizeScoringWeights({
      required_skills: 70,
      relevant_experience: 50,
      project_evidence: 30,
      education: 20,
      preferred_skills: 20,
      semantic_similarity: 10,
    });
    const sum = Object.values(normalized).reduce((acc, v) => acc + v, 0);
    expect(sum).toBeCloseTo(1, 5);
    expect(normalized.required_skills).toBeCloseTo(0.35, 5);

    expect(() =>
      scoringWeightsSchema.parse({
        required_skills: -0.1,
        relevant_experience: 0.5,
        project_evidence: 0.2,
        education: 0.1,
        preferred_skills: 0.1,
        semantic_similarity: 0.2,
      })
    ).toThrow();

    expect(() =>
      scoringWeightsSchema.parse({
        required_skills: 0,
        relevant_experience: 0,
        project_evidence: 0,
        education: 0,
        preferred_skills: 0,
        semantic_similarity: 0,
      })
    ).toThrow();
  });

  it("validates analyzed job requirements, job list/detail/delete, and matching contract schemas", () => {
    const analyzed = analyzedJobRequirementsSchema.parse({
      title: "Senior Backend Engineer",
      department: "Platform Engineering",
      location: "Remote (US)",
      employment_type: "Full-time",
      required_skills: ["Python", "FastAPI", "PostgreSQL"],
      preferred_skills: ["Kubernetes", "Redis"],
      minimum_experience: 5,
      education_requirements: ["B.S. in Computer Science or equivalent experience"],
      responsibilities: ["Design multi-tenant APIs", "Mentor engineers"],
      summary_notes: ["Strong focus on reliability and SQL modeling."],
      model_version: "gemini-2.5-flash",
    });
    expect(analyzed.required_skills).toEqual(["Python", "FastAPI", "PostgreSQL"]);
    expect(analyzed.minimum_experience).toBe(5);

    const jobSummary = {
      id: JOB_ID,
      organization_id: ORG_ID,
      title: "Senior Backend Engineer",
      department: "Platform Engineering",
      location: "Remote (US)",
      employment_type: "Full-time",
      description_text: "Build resilient multi-tenant hiring systems.",
      required_skills: ["Python", "FastAPI", "PostgreSQL"],
      preferred_skills: ["Kubernetes"],
      minimum_experience: 5,
      education_requirements: ["B.S. Computer Science"],
      responsibilities: ["Own backend services"],
      scoring_weights: DEFAULT_SCORING_WEIGHTS,
      status: "open",
      ai_analyzed_at: "2026-12-20T12:00:00Z",
      match_count: 3,
      created_at: "2026-12-20T11:00:00Z",
      updated_at: "2026-12-20T12:00:00Z",
    };

    const listResp = jobListResponseSchema.parse({
      items: [jobSummary],
      total: 1,
      page: 1,
      page_size: 20,
      total_pages: 1,
    });
    expect(listResp.items[0].status).toBe("open");
    expect(listResp.items[0].match_count).toBe(3);

    const detailResp = jobDetailResponseSchema.parse({
      ...jobSummary,
      requirements_json: { minimum_experience: 5 },
      rubric_json: { version: "v1.0" },
    });
    expect(detailResp.title).toBe("Senior Backend Engineer");

    const delResp = jobDeleteResponseSchema.parse({
      deleted: true,
      job_id: JOB_ID,
      organization_id: ORG_ID,
    });
    expect(delResp.deleted).toBe(true);

    const component = rubricComponentScoreSchema.parse({
      criterion: "required_skills",
      weight: 0.35,
      raw_score: 88,
      weighted_points: 30.8,
      rationale: "Matched 3 of 3 required skills.",
    });
    expect(component.weighted_points).toBe(30.8);

    const matchItem = candidateMatchItemSchema.parse({
      id: MATCH_ID,
      organization_id: ORG_ID,
      job_id: JOB_ID,
      candidate_id: CAND_ID,
      candidate_name: "Elena Rostova",
      candidate_title: "Staff Platform Engineer",
      candidate_email: "elena@example.com",
      candidate_location: "Seattle, WA",
      years_experience: 8,
      pipeline_stage: "parsed",
      overall_score: 89.5,
      scoring_version: "v1.0",
      model_version: "deterministic-v1.0",
      required_skills_matched: ["Python", "FastAPI", "PostgreSQL"],
      missing_required_skills: [],
      preferred_skills_matched: ["Kubernetes"],
      experience_evidence: ["8 years across backend platform roles"],
      strengths: ["Deep FastAPI and PostgreSQL ownership"],
      gaps: [],
      explanation: "Strong alignment with required skills and experience.",
      limitations:
        "Score measures rubric evidence alignment only, not hiring probability.",
      evidence_citations: [
        {
          source: "resume",
          criterion: "required_skills",
          snippet: "Built multi-tenant FastAPI & PostgreSQL services",
        },
      ],
      rubric_breakdown: [component],
      semantic_similarity: 0.84,
      weights_snapshot: DEFAULT_SCORING_WEIGHTS,
      matched_at: "2026-12-20T12:15:00Z",
    });
    expect(matchItem.overall_score).toBe(89.5);

    const runReq = matchRunRequestSchema.parse({
      weights: DEFAULT_SCORING_WEIGHTS,
      refresh: true,
    });
    expect(runReq.refresh).toBe(true);

    const runResp = matchRunResponseSchema.parse({
      job_id: JOB_ID,
      scoring_version: "v1.0",
      model_version: "deterministic-v1.0",
      weights_used: DEFAULT_SCORING_WEIGHTS,
      matched_count: 1,
      generated_at: "2026-12-20T12:15:00Z",
      matches: [matchItem],
    });
    expect(runResp.matched_count).toBe(1);

    const matchList = matchListResponseSchema.parse({
      job: jobSummary,
      matches: [matchItem],
      total: 1,
      scoring_version: "v1.0",
      default_weights: DEFAULT_SCORING_WEIGHTS,
    });
    expect(matchList.total).toBe(1);
  });

  it("validates jobFormSchema weight sum == 100% and normalizes create/update payloads", () => {
    expect(parseStringListInput("Python, FastAPI\npython, PostgreSQL")).toEqual([
      "Python",
      "FastAPI",
      "PostgreSQL",
    ]);

    const validForm: JobFormValues = {
      title: "Senior Backend Engineer",
      department: "Engineering",
      location: "Remote",
      employment_type: "Full-time",
      status: "open",
      description_text:
        "We need a senior backend engineer experienced in Python, FastAPI, and PostgreSQL to build multi-tenant SaaS services.",
      required_skills_text: "Python, FastAPI, PostgreSQL",
      preferred_skills_text: "Kubernetes, Redis",
      minimum_experience: "5",
      education_requirements_text: "B.S. in Computer Science",
      responsibilities_text: "Design APIs\nMentor junior engineers",
      weight_required_skills: 35,
      weight_relevant_experience: 25,
      weight_project_evidence: 15,
      weight_education: 10,
      weight_preferred_skills: 10,
      weight_semantic_similarity: 5,
    };

    const parsed = jobFormSchema.parse(validForm);
    const createPayload = toJobCreatePayload(parsed);
    expect(createPayload.required_skills).toEqual([
      "Python",
      "FastAPI",
      "PostgreSQL",
    ]);
    expect(createPayload.minimum_experience).toBe(5);
    expect(createPayload.scoring_weights).toEqual(DEFAULT_SCORING_WEIGHTS);

    const updatePayload = toJobUpdatePayload(parsed);
    expect(updatePayload.status).toBe("open");
    expect(updatePayload.responsibilities).toEqual([
      "Design APIs",
      "Mentor junior engineers",
    ]);

    const badWeightsResult = jobFormSchema.safeParse({
      ...validForm,
      weight_required_skills: 50,
    });
    expect(badWeightsResult.success).toBe(false);
  });

  it("builds job query strings and invokes listJobs, getJob, createJob, updateJob, archiveJob, deleteJob, and analyzeJobDescription", async () => {
    const qs = buildJobsQueryString({
      search: "backend",
      status: "active",
      employmentType: "Full-time",
      department: "Engineering",
      sortBy: "created_at",
      sortOrder: "desc",
      page: 2,
      pageSize: 10,
    });
    const params = new URLSearchParams(qs);
    expect(params.get("search")).toBe("backend");
    expect(params.get("status")).toBe("open");
    expect(params.get("employment_type")).toBe("Full-time");
    expect(params.get("department")).toBe("Engineering");
    expect(params.get("sort_by")).toBe("created_at");
    expect(params.get("sort_order")).toBe("desc");
    expect(params.get("page")).toBe("2");
    expect(params.get("page_size")).toBe("10");

    expect(jobsQueryKeys.detail(ORG_ID, JOB_ID)).toEqual([
      "jobs",
      "detail",
      ORG_ID,
      JOB_ID,
    ]);

    const sampleJob = {
      id: JOB_ID,
      organization_id: ORG_ID,
      title: "Senior Backend Engineer",
      department: "Engineering",
      location: "Remote",
      employment_type: "Full-time",
      description_text: "Build reliable APIs.",
      required_skills: ["Python", "FastAPI"],
      preferred_skills: ["Kubernetes"],
      minimum_experience: 5,
      education_requirements: [],
      responsibilities: ["Own API architecture"],
      scoring_weights: DEFAULT_SCORING_WEIGHTS,
      status: "open",
      match_count: 2,
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url.includes("/api/v1/jobs/analyze") && method === "POST") {
        return new Response(
          JSON.stringify({
            title: "Senior Backend Engineer",
            required_skills: ["Python", "FastAPI"],
            preferred_skills: ["Kubernetes"],
            minimum_experience: 5,
            education_requirements: ["B.S. Computer Science"],
            responsibilities: ["Build reliable APIs"],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }

      if (url.endsWith("/archive") && method === "POST") {
        return new Response(
          JSON.stringify({ ...sampleJob, status: "archived" }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }

      if (url.includes(`/api/v1/jobs/${JOB_ID}`) && method === "DELETE") {
        return new Response(
          JSON.stringify({
            deleted: true,
            job_id: JOB_ID,
            organization_id: ORG_ID,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }

      if (url.includes(`/api/v1/jobs/${JOB_ID}`) && (method === "GET" || method === "PATCH")) {
        return new Response(JSON.stringify(sampleJob), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }

      if (url.includes("/api/v1/jobs?") && method === "GET") {
        return new Response(
          JSON.stringify({
            items: [sampleJob],
            total: 1,
            page: 1,
            page_size: 20,
            total_pages: 1,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }

      if (url.endsWith("/api/v1/jobs") && method === "POST") {
        return new Response(JSON.stringify(sampleJob), {
          status: 201,
          headers: { "content-type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ detail: "Not found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      });
    });

    vi.stubGlobal("fetch", fetchMock);

    const listed = await listJobs({
      status: "open",
      organizationId: ORG_ID,
      accessToken: "tok",
    });
    expect(listed.items).toHaveLength(1);

    const detail = await getJob(JOB_ID, ORG_ID, { accessToken: "tok" });
    expect(detail.match_count).toBe(2);

    const analyzed = await analyzeJobDescription(
      { description_text: "Looking for Python FastAPI engineer with 5+ years." },
      ORG_ID,
      { accessToken: "tok" }
    );
    expect(analyzed.required_skills).toEqual(["Python", "FastAPI"]);

    const created = await createJob(
      {
        title: "Senior Backend Engineer",
        description_text: "Build reliable APIs.",
        status: "open",
        required_skills: ["Python", "FastAPI"],
        preferred_skills: ["Kubernetes"],
        minimum_experience: 5,
        scoring_weights: DEFAULT_SCORING_WEIGHTS,
      },
      ORG_ID,
      { accessToken: "tok" }
    );
    expect(created.id).toBe(JOB_ID);

    const updated = await updateJob(
      JOB_ID,
      { title: "Staff Backend Engineer" },
      ORG_ID,
      { accessToken: "tok" }
    );
    expect(updated.id).toBe(JOB_ID);

    const archived = await archiveJob(JOB_ID, ORG_ID, { accessToken: "tok" });
    expect(archived.status).toBe("archived");

    const deleted = await deleteJob(JOB_ID, ORG_ID, { accessToken: "tok" });
    expect(deleted.deleted).toBe(true);

    await expect(
      getJob(JOB_ID, ORG_ID)
    ).rejects.toBeInstanceOf(ApiError);
  });
});
