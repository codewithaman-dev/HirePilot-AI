import { afterEach, describe, expect, it, vi } from "vitest";

import {
  dispatchAgentSseEvent,
  formatAgentIntentLabel,
  getToolStatusMeta,
  mapAgentErrorToMessage,
  streamAgentMessage,
  upsertApprovalCheckpoint,
  upsertToolActivity,
} from "@/lib/agent-api";
import {
  agentRunResponseSchema,
  agentToolsListResponseSchema,
  approvalCheckpointItemSchema,
  candidateCardItemSchema,
  extractAgentExtrasFromMetadata,
  toolActivityItemSchema,
} from "@/lib/agent-types";
import { ApiError } from "@/lib/api";

describe("Phase 6 agent Zod schemas", () => {
  it("parses ToolActivityItem with mock-provider honesty flags", () => {
    const parsed = toolActivityItemSchema.parse({
      id: "tool-1",
      tool_name: "send_email",
      status: "awaiting_approval",
      requires_approval: true,
      arguments_summary: { candidate_id: "cand-1", subject: "Interview invite" },
      result_summary: { approval_created: true },
      error: null,
      duration_ms: 42,
      approval_request_id: "appr-1",
      retries: 0,
      is_mock: true,
      provider: "mock_email",
    });

    expect(parsed.status).toBe("awaiting_approval");
    expect(parsed.is_mock).toBe(true);
    expect(parsed.provider).toBe("mock_email");
  });

  it("parses CandidateCardItem and ApprovalCheckpointItem", () => {
    const cand = candidateCardItemSchema.parse({
      id: "cand-1",
      full_name: "Asha Rao",
      current_title: "Senior Backend Engineer",
      location: "Bengaluru",
      years_experience: 6,
      pipeline_stage: "interview",
      skills: ["Python", "FastAPI", "PostgreSQL"],
      match_score: 88,
      summary: "Led distributed FastAPI microservices.",
    });
    expect(cand.match_score).toBe(88);

    const approval = approvalCheckpointItemSchema.parse({
      id: "appr-1",
      action_type: "schedule_interview",
      target_entity_type: "candidate",
      target_entity_id: "cand-1",
      target_label: "Asha Rao",
      status: "pending",
      rationale: "Schedule technical screen",
      payload_preview: { interview_type: "technical" },
      is_mock_provider: true,
      provider: "mock_calendar",
    });
    expect(approval.is_mock_provider).toBe(true);
    expect(approval.status).toBe("pending");
  });

  it("parses full AgentRunResponse and tool list envelope", () => {
    const response = agentRunResponseSchema.parse({
      conversation: { id: "conv-1", title: "Backend search" },
      user_message: { id: "m1", role: "user", content: "Find FastAPI devs" },
      assistant_message: {
        id: "m2",
        role: "assistant",
        content: "Found Asha Rao [1].",
      },
      intent: "candidate_search",
      tool_activity: [
        {
          id: "t1",
          tool_name: "search_candidates",
          status: "completed",
          duration_ms: 15,
        },
      ],
      candidate_cards: [{ id: "c1", full_name: "Asha Rao" }],
      sources: [{ citation_number: 1, chunk_text: "FastAPI APIs", similarity: 0.9 }],
      approval_requests: [],
      execution_stats: { total_steps: 1 },
    });

    expect(response.intent).toBe("candidate_search");
    expect(response.tool_activity[0]?.status).toBe("completed");
    expect(response.candidate_cards[0]?.full_name).toBe("Asha Rao");

    const tools = agentToolsListResponseSchema.parse({
      tools: [
        {
          name: "send_email",
          description: "Draft outreach email",
          requires_approval: true,
          allowed_roles: ["owner", "admin", "recruiter"],
          provider_mode: "mock",
        },
      ],
    });
    expect(tools.tools[0]?.provider_mode).toBe("mock");
  });

  it("safely extracts persisted agent extras from message metadata", () => {
    const extras = extractAgentExtrasFromMetadata({
      metadata: {
        intent: "job_matching",
        tool_activity: [
          { id: "t1", tool_name: "match_job_description", status: "completed" },
        ],
        candidate_cards: [{ id: "c1", full_name: "Devon Lee", match_score: 79 }],
        approval_requests: [
          {
            id: "a1",
            action_type: "send_email",
            status: "pending",
            is_mock_provider: true,
          },
        ],
      },
    });

    expect(extras.intent).toBe("job_matching");
    expect(extras.tool_activity).toHaveLength(1);
    expect(extras.candidate_cards?.[0]?.match_score).toBe(79);
    expect(extras.approval_requests?.[0]?.is_mock_provider).toBe(true);

    const bad = extractAgentExtrasFromMetadata({
      metadata: { intent: "unknown_x", tool_activity: [{ bad: true }] },
    });
    expect(bad.intent).toBeNull();
    expect(bad.tool_activity).toEqual([]);
  });
});

describe("Phase 6 SSE event dispatcher & helpers", () => {
  it("dispatches all agent SSE event types cleanly", () => {
    const onStatus = vi.fn();
    const onToolStart = vi.fn();
    const onToolEnd = vi.fn();
    const onCandidates = vi.fn();
    const onApproval = vi.fn();
    const onSources = vi.fn();
    const onDelta = vi.fn();
    const onDone = vi.fn();
    const onError = vi.fn();

    const cbs = {
      onStatus,
      onToolStart,
      onToolEnd,
      onCandidates,
      onApproval,
      onSources,
      onDelta,
      onDone,
      onError,
    };

    dispatchAgentSseEvent(
      {
        event: "status",
        data: JSON.stringify({
          step: "identify_intent",
          message: "Identifying workflow...",
          intent: "interview_scheduling",
        }),
      },
      cbs
    );
    expect(onStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        step: "identify_intent",
        intent: "interview_scheduling",
      })
    );

    dispatchAgentSseEvent(
      {
        event: "tool_start",
        data: JSON.stringify({
          id: "t1",
          tool_name: "check_calendar",
          requires_approval: true,
          arguments_summary: { duration_minutes: 30 },
        }),
      },
      cbs
    );
    expect(onToolStart).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "t1",
        tool_name: "check_calendar",
        status: "running",
      })
    );

    dispatchAgentSseEvent(
      {
        event: "tool_end",
        data: JSON.stringify({
          id: "t1",
          tool_name: "check_calendar",
          status: "awaiting_approval",
          requires_approval: true,
          is_mock: true,
          provider: "mock_calendar",
          duration_ms: 19,
        }),
      },
      cbs
    );
    expect(onToolEnd).toHaveBeenCalledWith(
      expect.objectContaining({ status: "awaiting_approval", is_mock: true })
    );

    dispatchAgentSseEvent(
      {
        event: "candidates",
        data: JSON.stringify({
          candidate_cards: [{ id: "c1", full_name: "Maya Lin" }],
        }),
      },
      cbs
    );
    expect(onCandidates).toHaveBeenCalledWith([
      expect.objectContaining({ id: "c1", full_name: "Maya Lin" }),
    ]);

    dispatchAgentSseEvent(
      {
        event: "approval",
        data: JSON.stringify({
          approval_requests: [
            {
              id: "appr-1",
              action_type: "create_interview",
              status: "pending",
              is_mock_provider: true,
            },
          ],
        }),
      },
      cbs
    );
    expect(onApproval).toHaveBeenCalledWith(
      expect.objectContaining({ id: "appr-1", is_mock_provider: true })
    );

    dispatchAgentSseEvent(
      {
        event: "sources",
        data: JSON.stringify({
          sources: [{ citation_number: 1, chunk_text: "Built Go APIs" }],
        }),
      },
      cbs
    );
    expect(onSources).toHaveBeenCalledWith([
      expect.objectContaining({ citation_number: 1 }),
    ]);

    dispatchAgentSseEvent(
      { event: "delta", data: JSON.stringify({ text: "Hello " }) },
      cbs
    );
    expect(onDelta).toHaveBeenCalledWith("Hello ");

    dispatchAgentSseEvent(
      {
        event: "done",
        data: JSON.stringify({
          intent: "interview_scheduling",
          execution_stats: { duration_ms: 120 },
        }),
      },
      cbs
    );
    expect(onDone).toHaveBeenCalledWith(
      expect.objectContaining({ intent: "interview_scheduling" })
    );

    dispatchAgentSseEvent(
      {
        event: "error",
        data: JSON.stringify({ code: "timeout", message: "Turn timed out" }),
      },
      cbs
    );
    expect(onError).toHaveBeenCalledWith({
      code: "timeout",
      message: "Turn timed out",
    });
  });

  it("upserts tool activity and approval checkpoints without duplicates", () => {
    const start = toolActivityItemSchema.parse({
      id: "t1",
      tool_name: "list_jobs",
      status: "running",
    });
    const end = toolActivityItemSchema.parse({
      id: "t1",
      tool_name: "list_jobs",
      status: "completed",
      duration_ms: 25,
    });
    const merged = upsertToolActivity(upsertToolActivity([], start), end);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.status).toBe("completed");
    expect(merged[0]?.duration_ms).toBe(25);

    const a1 = approvalCheckpointItemSchema.parse({
      id: "a1",
      action_type: "send_email",
      status: "pending",
    });
    const a2 = approvalCheckpointItemSchema.parse({
      id: "a1",
      action_type: "send_email",
      status: "approved",
    });
    const approvals = upsertApprovalCheckpoint(
      upsertApprovalCheckpoint([], a1),
      a2
    );
    expect(approvals).toHaveLength(1);
    expect(approvals[0]?.status).toBe("approved");
  });

  it("maps permission, timeout, validation, and provider errors clearly", () => {
    expect(mapAgentErrorToMessage({ status: 403 }).kind).toBe("permission");
    expect(mapAgentErrorToMessage({ code: "timed_out" }).kind).toBe("timeout");
    expect(mapAgentErrorToMessage({ status: 422 }).kind).toBe("validation");
    expect(mapAgentErrorToMessage({ status: 503 }).kind).toBe("provider");
    expect(formatAgentIntentLabel("candidate_comparison")).toBe(
      "Candidate comparison"
    );
    expect(getToolStatusMeta("awaiting_approval").label).toBe(
      "Awaiting approval"
    );
  });
});

describe("streamAgentMessage HTTP & stream handling", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("throws 401 ApiError when no auth token is available", async () => {
    await expect(
      streamAgentMessage(
        "conv-1",
        { content: "Hello" },
        { accessToken: "" }
      )
    ).rejects.toBeInstanceOf(ApiError);
  });

  it("streams chunked SSE frames with Bearer + X-Organization-Id headers", async () => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'event: tool_start\ndata: {"id":"t1","tool_name":"search_candidates"}\n\n'
          )
        );
        controller.enqueue(
          encoder.encode(
            'event: delta\ndata: {"text":"Found match."}\n\nevent: done\ndata: {"intent":"candidate_search"}\n\n'
          )
        );
        controller.close();
      },
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(body, {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        })
      );

    const onToolStart = vi.fn();
    const onDelta = vi.fn();
    const onDone = vi.fn();

    await streamAgentMessage(
      "conv-1",
      { content: "Find FastAPI candidates" },
      {
        accessToken: "jwt-123",
        organizationId: "org-123",
        onToolStart,
        onDelta,
        onDone,
      }
    );

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(String(url)).toContain("/api/v1/agent/conversations/conv-1/stream");
    const headers = init?.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer jwt-123");
    expect(headers.get("X-Organization-Id")).toBe("org-123");
    expect(onToolStart).toHaveBeenCalledTimes(1);
    expect(onDelta).toHaveBeenCalledWith("Found match.");
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
