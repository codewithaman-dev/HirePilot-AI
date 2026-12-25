import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import {
  buildCandidatesQueryString,
  candidateEditFormSchema,
  deleteCandidate,
  getCandidate,
  getPaginationWindow,
  getResumeSignedUrl,
  listCandidates,
  parseSkillsInput,
  retryCandidateResume,
  toCandidateUpdatePayload,
  updateCandidate,
  type CandidateEditFormValues,
} from "@/lib/candidates-api";
import {
  candidateDetailResponseSchema,
  candidateListResponseSchema,
  candidateUpdateInputSchema,
} from "@/lib/phase3-types";

const ORG_ID = "11111111-1111-1111-1111-111111111111";
const CAND_ID = "22222222-2222-2222-2222-222222222222";
const RESUME_ID = "33333333-3333-3333-3333-333333333333";

describe("Phase 3 candidate schemas, form validation, and API helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("validates candidate list and detail responses including confidence and prompt injection metadata", () => {
    const listPayload = {
      items: [
        {
          id: CAND_ID,
          organization_id: ORG_ID,
          full_name: "Elena Rostova",
          email: "elena@example.com",
          location: "Seattle, WA",
          current_title: "Staff Platform Engineer",
          years_experience: 8.5,
          skills: ["Python", "FastAPI", "PostgreSQL"],
          pipeline_stage: "parsed",
          parse_status: "parsed",
          resume_count: 1,
          latest_resume_id: RESUME_ID,
          confidence_score: 0.94,
          prompt_injection_flagged: true,
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
      total_pages: 1,
    };

    const parsedList = candidateListResponseSchema.parse(listPayload);
    expect(parsedList.items).toHaveLength(1);
    expect(parsedList.items[0].prompt_injection_flagged).toBe(true);
    expect(parsedList.items[0].skills).toEqual([
      "Python",
      "FastAPI",
      "PostgreSQL",
    ]);

    const detailPayload = {
      id: CAND_ID,
      organization_id: ORG_ID,
      full_name: "Elena Rostova",
      email: "elena@example.com",
      current_title: "Staff Platform Engineer",
      years_experience: 8.5,
      years_experience_evidence:
        "2018-01 to 2026-06 across Acme Cloud and Orbital Systems",
      pipeline_stage: "parsed",
      skills: ["Python", "FastAPI"],
      education: [
        {
          institution: "University of Washington",
          degree: "B.S.",
          field_of_study: "Computer Science",
          start_date: "2013",
          end_date: "2017",
        },
      ],
      work_history: [
        {
          company: "Orbital Systems",
          title: "Staff Platform Engineer",
          start_date: "2022-03",
          is_current: true,
          highlights: ["Scaled multi-tenant API to 50k RPS"],
        },
      ],
      projects: [
        {
          name: "pg-rls-audit",
          technologies: ["PostgreSQL", "Python"],
        },
      ],
      certifications: [
        {
          name: "AWS Solutions Architect",
          issuer: "Amazon Web Services",
        },
      ],
      linkedin_url: "https://linkedin.com/in/elena-rostova",
      github_url: "https://github.com/erostova",
      portfolio_url: "https://elena.dev",
      field_confidence: {
        full_name: { score: 0.99, status: "verified", note: "Header match" },
        years_experience: {
          score: 0.72,
          status: "uncertain",
          note: "Overlapping internship dates",
        },
        portfolio_url: { score: 0.0, status: "missing", note: null },
      },
      overall_confidence: 0.91,
      uncertainty_notes: ["Verify overlapping internship duration in 2016."],
      evidence_snippets: ["Staff Platform Engineer at Orbital Systems (2022–Present)"],
      prompt_injection_flags: ["ignore previous instructions"],
      resumes: [
        {
          id: RESUME_ID,
          organization_id: ORG_ID,
          candidate_id: CAND_ID,
          file_name: "elena-rostova.pdf",
          mime_type: "application/pdf",
          file_size_bytes: 245120,
          storage_path: `${ORG_ID}/${RESUME_ID}/elena-rostova.pdf`,
          parse_status: "parsed",
          extraction_method: "pypdf",
          raw_text: "Elena Rostova\nStaff Platform Engineer...",
          prompt_injection_flags: ["ignore previous instructions"],
        },
      ],
    };

    const parsedDetail = candidateDetailResponseSchema.parse(detailPayload);
    expect(parsedDetail.field_confidence.years_experience.status).toBe(
      "uncertain"
    );
    expect(parsedDetail.resumes[0].raw_text).toContain("Elena Rostova");
    expect(parsedDetail.prompt_injection_flags).toEqual([
      "ignore previous instructions",
    ]);

    expect(() =>
      candidateDetailResponseSchema.parse({
        id: CAND_ID,
        organization_id: ORG_ID,
        full_name: "Bad Confidence",
        field_confidence: {
          email: { score: 1.5, status: "verified" },
        },
      })
    ).toThrow();
  });

  it("validates candidate update form schema and normalizes PATCH payload", () => {
    const validForm: CandidateEditFormValues = {
      full_name: "  Elena Rostova ",
      current_title: " Principal Engineer ",
      pipeline_stage: "interviewing",
      location: "",
      email: "elena@example.com",
      phone: "",
      years_experience: "9.5",
      summary: "Builds reliable distributed systems.",
      skills_text: "Python, TypeScript, python, FastAPI , ",
      linkedin_url: "https://linkedin.com/in/elena",
      github_url: "",
      portfolio_url: "https://elena.dev",
    };

    expect(candidateEditFormSchema.safeParse(validForm).success).toBe(true);
    const normalized = toCandidateUpdatePayload(validForm);
    expect(normalized).toEqual({
      full_name: "Elena Rostova",
      current_title: "Principal Engineer",
      pipeline_stage: "interviewing",
      location: null,
      email: "elena@example.com",
      phone: null,
      years_experience: 9.5,
      summary: "Builds reliable distributed systems.",
      skills: ["Python", "TypeScript", "FastAPI"],
      linkedin_url: "https://linkedin.com/in/elena",
      github_url: null,
      portfolio_url: "https://elena.dev",
    });

    expect(
      candidateEditFormSchema.safeParse({
        ...validForm,
        full_name: "   ",
      }).success
    ).toBe(false);

    expect(
      candidateEditFormSchema.safeParse({
        ...validForm,
        email: "not-an-email",
      }).success
    ).toBe(false);

    expect(
      candidateEditFormSchema.safeParse({
        ...validForm,
        linkedin_url: "javascript:alert(1)",
      }).success
    ).toBe(false);

    expect(
      candidateEditFormSchema.safeParse({
        ...validForm,
        years_experience: "-2",
      }).success
    ).toBe(false);

    expect(
      candidateUpdateInputSchema.safeParse({
        pipeline_stage: "unknown_stage",
      }).success
    ).toBe(false);
  });

  it("builds query strings, pagination windows, and deduplicated skill lists", () => {
    expect(
      buildCandidatesQueryString({
        search: "  Elena ",
        pipelineStage: "all",
        parseStatus: "parsed",
        skill: " Python ",
        page: 2,
        pageSize: 25,
      })
    ).toBe("search=Elena&parse_status=parsed&skill=Python&page=2&page_size=25");

    expect(
      buildCandidatesQueryString({
        search: "   ",
        pipelineStage: "interviewing",
        parseStatus: "all",
        page: 0,
        pageSize: 500,
      })
    ).toBe("pipeline_stage=interviewing&page=1&page_size=100");

    expect(getPaginationWindow(3, 8, 155, 20)).toEqual({
      page: 3,
      totalPages: 8,
      total: 155,
      pageSize: 20,
      startItem: 41,
      endItem: 60,
      hasPrevious: true,
      hasNext: true,
      pageNumbers: [1, 2, 3, 4, 5],
    });

    expect(getPaginationWindow(1, 0, 0, 20)).toEqual({
      page: 1,
      totalPages: 0,
      total: 0,
      pageSize: 20,
      startItem: 0,
      endItem: 0,
      hasPrevious: false,
      hasNext: false,
      pageNumbers: [],
    });

    expect(
      parseSkillsInput("React, TypeScript, react, , Node.js, typescript ")
    ).toEqual(["React", "TypeScript", "Node.js"]);
  });

  it("calls candidates and signed-url endpoints with tenant headers and validates responses", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [],
          total: 0,
          page: 1,
          page_size: 10,
          total_pages: 0,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const listRes = await listCandidates({
      search: "Maya",
      pipelineStage: "matched",
      parseStatus: "parsed",
      skill: "Go",
      page: 1,
      pageSize: 10,
      organizationId: ORG_ID,
      accessToken: "token-123",
    });
    expect(listRes.total).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [listUrl, listInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(listUrl).toContain(
      "/api/v1/candidates?search=Maya&pipeline_stage=matched&parse_status=parsed&skill=Go&page=1&page_size=10"
    );
    expect((listInit.headers as Headers).get("X-Organization-Id")).toBe(ORG_ID);
    expect((listInit.headers as Headers).get("Authorization")).toBe(
      "Bearer token-123"
    );

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: CAND_ID,
          organization_id: ORG_ID,
          full_name: "Maya Lin",
          pipeline_stage: "matched",
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    const detailRes = await getCandidate(CAND_ID, ORG_ID, {
      accessToken: "token-123",
    });
    expect(detailRes.full_name).toBe("Maya Lin");

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: CAND_ID,
          organization_id: ORG_ID,
          full_name: "Maya Lin",
          pipeline_stage: "offer",
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    const updatedRes = await updateCandidate(
      CAND_ID,
      { pipeline_stage: "offer" },
      ORG_ID,
      { accessToken: "token-123" }
    );
    expect(updatedRes.pipeline_stage).toBe("offer");
    const [, patchInit] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(patchInit.method).toBe("PATCH");

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          resume_id: RESUME_ID,
          file_name: "maya.pdf",
          mime_type: "application/pdf",
          signed_url: "https://storage.local/signed/maya.pdf?token=abc",
          expires_in: 300,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    const signedRes = await getResumeSignedUrl(RESUME_ID, ORG_ID, {
      accessToken: "token-123",
    });
    expect(signedRes.signed_url).toContain("token=abc");

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          file_name: "maya.pdf",
          status: "parsed",
          candidate_id: CAND_ID,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    const retryRes = await retryCandidateResume(RESUME_ID, ORG_ID, {
      accessToken: "token-123",
    });
    expect(retryRes.status).toBe("parsed");

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          deleted: true,
          candidate_id: CAND_ID,
          organization_id: ORG_ID,
          deleted_resumes_count: 1,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    const delRes = await deleteCandidate(CAND_ID, ORG_ID, {
      accessToken: "token-123",
    });
    expect(delRes.deleted).toBe(true);
    expect(delRes.deleted_resumes_count).toBe(1);

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "forbidden",
            message: "Viewer role cannot delete candidates.",
          },
        }),
        { status: 403, headers: { "content-type": "application/json" } }
      )
    );
    await expect(
      deleteCandidate(CAND_ID, ORG_ID, { accessToken: "token-123" })
    ).rejects.toBeInstanceOf(ApiError);
  });
});
