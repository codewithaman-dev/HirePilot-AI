import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import {
  buildAssistantContextSummary,
  extractCitedNumbers,
  findCitationByNumber,
  formatSimilarityPercent,
  parseSkillFilterInput,
  parseSseChunk,
  streamAssistantMessage,
} from "@/lib/assistant-api";
import {
  assistantMessageSchema,
  assistantSendMessageResponseSchema,
  conversationDeleteResponseSchema,
  conversationDetailResponseSchema,
  conversationListResponseSchema,
  ragIndexAllResponseSchema,
  ragIndexResponseSchema,
  ragSearchResponseSchema,
  ragStatusResponseSchema,
} from "@/lib/phase5-types";

describe("Phase 5 Zod schemas", () => {
  it("validates RAG status response", () => {
    const parsed = ragStatusResponseSchema.parse({
      total_resumes: 12,
      indexed_resumes: 10,
      not_indexed_resumes: 1,
      failed_resumes: 1,
      total_chunks: 48,
      embedding_model: "gemini-embedding-001",
      embedding_dimensions: 768,
      last_indexed_at: "2026-12-20T12:00:00Z",
    });

    expect(parsed.indexed_resumes).toBe(10);
    expect(parsed.embedding_dimensions).toBe(768);
  });

  it("validates single resume index and bulk index-all responses", () => {
    const single = ragIndexResponseSchema.parse({
      resume_id: "11111111-1111-4111-8111-111111111111",
      candidate_id: "22222222-2222-4222-8222-222222222222",
      status: "indexed",
      chunks_created: 5,
      embedding_model: "gemini-embedding-001",
      embedding_dimensions: 768,
    });
    expect(single.chunks_created).toBe(5);

    const bulk = ragIndexAllResponseSchema.parse({
      indexed: 4,
      failed: 1,
      skipped: 2,
      total_chunks: 22,
      embedding_model: "gemini-embedding-001",
      embedding_dimensions: 768,
      results: [single],
    });
    expect(bulk.indexed).toBe(4);
    expect(bulk.results).toHaveLength(1);
  });

  it("validates semantic search response and similarity bounds", () => {
    const parsed = ragSearchResponseSchema.parse({
      query: "Python FastAPI PostgreSQL",
      results: [
        {
          chunk_id: "chunk-1",
          resume_id: "res-1",
          candidate_id: "cand-1",
          candidate_name: "Asha Rao",
          candidate_title: "Backend Engineer",
          resume_file_name: "asha_rao_cv.pdf",
          chunk_index: 2,
          chunk_text: "Built FastAPI services backed by PostgreSQL and Docker.",
          similarity: 0.8742,
          embedding_model: "gemini-embedding-001",
          skills: ["Python", "FastAPI", "PostgreSQL"],
        },
      ],
      total: 1,
      embedding_model: "gemini-embedding-001",
      embedding_dimensions: 768,
      latency_ms: 142.5,
    });

    expect(parsed.results[0]?.candidate_name).toBe("Asha Rao");
    expect(parsed.results[0]?.similarity).toBeCloseTo(0.8742);
  });

  it("tolerates both array and { items, total } envelopes for conversations list", () => {
    const item = {
      id: "conv-1",
      organization_id: "org-1",
      title: "Backend shortlist",
      context_candidate_id: null,
      context_job_id: "job-1",
      message_count: 2,
      created_at: "2026-12-20T10:00:00Z",
      updated_at: "2026-12-20T10:05:00Z",
    };

    const wrapped = conversationListResponseSchema.parse({
      items: [item],
      total: 1,
    });
    expect(wrapped.items).toHaveLength(1);
    expect(wrapped.total).toBe(1);

    const bare = conversationListResponseSchema.parse([item]);
    expect(bare.items).toHaveLength(1);
    expect(bare.total).toBe(1);
  });

  it("validates grounded and insufficient_evidence assistant messages and detail responses", () => {
    const insufficientMsg = assistantMessageSchema.parse({
      id: "msg-2",
      conversation_id: "conv-1",
      role: "assistant",
      content:
        "I do not have enough grounded resume evidence to confirm Kubernetes certification.",
      evidence_status: "insufficient_evidence",
      explicit_evidence: [],
      interpretation: [
        "No indexed chunk mentions CKA or Kubernetes certification.",
      ],
      sources: [],
      created_at: "2026-12-20T10:06:00Z",
    });

    expect(insufficientMsg.evidence_status).toBe("insufficient_evidence");
    expect(insufficientMsg.sources).toEqual([]);

    const detail = conversationDetailResponseSchema.parse({
      conversation: {
        id: "conv-1",
        title: "Kubernetes check",
      },
      messages: [
        {
          id: "msg-1",
          role: "user",
          content: "Who has Kubernetes certification?",
          created_at: "2026-12-20T10:05:00Z",
        },
        insufficientMsg,
      ],
    });
    expect(detail.messages).toHaveLength(2);

    const sent = assistantSendMessageResponseSchema.parse({
      conversation: { id: "conv-1", title: "Kubernetes check" },
      user_message: { id: "msg-1", role: "user", content: "Hi" },
      assistant_message: insufficientMsg,
      sources: [],
    });
    expect(sent.assistant_message.id).toBe("msg-2");

    const deleted = conversationDeleteResponseSchema.parse({
      deleted: true,
      id: "conv-1",
    });
    expect(deleted.deleted).toBe(true);
  });
});

describe("parseSseChunk", () => {
  it("parses complete events and retains trailing partial frame", () => {
    const raw =
      'event: sources\ndata: [{"citation_number":1,"candidate_id":"c1","chunk_text":"React"}]\n\n' +
      'event: delta\ndata: {"text":"Hello "}\n\n' +
      'event: delta\ndata: {"text":"world';

    const { events, rest } = parseSseChunk(raw);

    expect(events).toHaveLength(2);
    expect(events[0]?.event).toBe("sources");
    expect(events[0]?.data).toContain("citation_number");
    expect(events[1]?.event).toBe("delta");
    expect(events[1]?.data).toBe('{"text":"Hello "}');
    expect(rest).toBe('event: delta\ndata: {"text":"world');
  });

  it("handles multi-line data fields, CRLF delimiters, and SSE comments", () => {
    const raw =
      ": heartbeat\r\n\r\n" +
      "event: delta\r\n" +
      "data: line one\r\n" +
      "data: line two\r\n\r\n" +
      'event: error\r\ndata: {"message":"Rate limited"}\r\n\r\n';

    const { events, rest } = parseSseChunk(raw);

    expect(rest).toBe("");
    expect(events).toEqual([
      { event: "delta", data: "line one\nline two" },
      { event: "error", data: '{"message":"Rate limited"}' },
    ]);
  });

  it("reassembles events split across chunk boundaries", () => {
    const chunk1 = 'event: delta\ndata: {"te';
    const chunk2 = 'xt":"FastAPI"}\n\nevent: done\ndata: {"evidence_status":"grounded"}\n\n';

    const pass1 = parseSseChunk(chunk1);
    expect(pass1.events).toHaveLength(0);

    const pass2 = parseSseChunk(pass1.rest + chunk2);
    expect(pass2.rest).toBe("");
    expect(pass2.events).toEqual([
      { event: "delta", data: '{"text":"FastAPI"}' },
      { event: "done", data: '{"evidence_status":"grounded"}' },
    ]);
  });
});

describe("streamAssistantMessage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends Authorization and X-Organization-Id headers and parses streamed events", async () => {
    const encoder = new TextEncoder();
    const parts = [
      'event: sources\ndata: [{"citation_number":1,"candidate_id":"cand-1","candidate_name":"Maya Lin","chunk_text":"TypeScript & React","similarity":0.91}]\n\n',
      'event: delta\ndata: {"text":"Maya Lin "}\n\n',
      'event: delta\ndata: {"text":"has React experience [1]."}\n\n',
      'event: done\ndata: {"assistant_message":{"id":"a1","role":"assistant","content":"Maya Lin has React experience [1].","evidence_status":"grounded"},"sources":[]}\n\n',
    ];

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        // Split deliberately mid-frame to prove boundary safety
        const combined = parts.join("");
        const mid = Math.floor(combined.length / 2);
        controller.enqueue(encoder.encode(combined.slice(0, mid)));
        controller.enqueue(encoder.encode(combined.slice(mid)));
        controller.close();
      },
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      );

    const sourcesReceived: unknown[] = [];
    const deltas: string[] = [];
    let donePayload: unknown = null;

    await streamAssistantMessage(
      "conv-123",
      { content: "Who knows React?", top_k: 5 },
      {
        accessToken: "jwt-token-xyz",
        organizationId: "org-abc",
        onSources: (sources) => sourcesReceived.push(...sources),
        onDelta: (chunk) => deltas.push(chunk),
        onDone: (payload) => {
          donePayload = payload;
        },
      }
    );

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(String(url)).toContain("/api/v1/assistant/conversations/conv-123/stream");
    expect(init?.method).toBe("POST");
    const headers = new Headers(init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer jwt-token-xyz");
    expect(headers.get("X-Organization-Id")).toBe("org-abc");
    expect(headers.get("Accept")).toBe("text/event-stream");

    expect(sourcesReceived).toHaveLength(1);
    expect(deltas.join("")).toBe("Maya Lin has React experience [1].");
    expect(donePayload).toBeTruthy();
  });

  it("throws ApiError when unauthenticated without token", async () => {
    await expect(
      streamAssistantMessage(
        "conv-1",
        { content: "Hello" },
        { accessToken: "" }
      )
    ).rejects.toBeInstanceOf(ApiError);
  });

  it("forwards error events from SSE stream", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'event: error\ndata: {"code":"model_error","message":"Provider timeout"}\n\n'
          )
        );
        controller.close();
      },
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      })
    );

    const onError = vi.fn();
    await streamAssistantMessage(
      "conv-1",
      { content: "Summarize projects" },
      {
        accessToken: "jwt-token",
        onError,
      }
    );

    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Provider timeout" })
    );
  });

  it("respects AbortController cancellation", async () => {
    const controller = new AbortController();
    vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        if (init?.signal?.aborted) {
          reject(new DOMException("Aborted", "AbortError"));
          return;
        }
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    });

    const promise = streamAssistantMessage(
      "conv-1",
      { content: "Long request" },
      {
        accessToken: "jwt-token",
        signal: controller.signal,
      }
    );

    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("assistant helper utilities", () => {
  it("builds concise context summary", () => {
    expect(buildAssistantContextSummary({})).toBe("All indexed resumes");
    expect(
      buildAssistantContextSummary({
        candidateName: "Asha Rao",
        jobTitle: "Senior Backend Engineer",
        topK: 8,
      })
    ).toBe("Candidate: Asha Rao · Job: Senior Backend Engineer · Top 8 chunks");
  });

  it("extracts and matches citation numbers", () => {
    const sources = [
      {
        citation_number: 1,
        chunk_id: "c1",
        resume_id: "r1",
        candidate_id: "cand-1",
        candidate_name: "Asha Rao",
        chunk_text: "FastAPI microservice",
        similarity: 0.91,
      },
      {
        citation_number: 2,
        chunk_id: "c2",
        resume_id: "r2",
        candidate_id: "cand-2",
        candidate_name: "Liam Chen",
        chunk_text: "PostgreSQL tuning",
        similarity: 0.84,
      },
    ];

    expect(extractCitedNumbers("Asha built APIs [1], Liam tuned DBs [2][1].")).toEqual([
      1,
      2,
    ]);
    expect(findCitationByNumber(sources, 2)?.candidate_name).toBe("Liam Chen");
    expect(findCitationByNumber(sources, 99)).toBeNull();
  });

  it("formats similarity percentage and parses skill filters", () => {
    expect(formatSimilarityPercent(0.8742)).toBe("87%");
    expect(formatSimilarityPercent(1.4)).toBe("100%");
    expect(formatSimilarityPercent(-0.2)).toBe("0%");
    expect(formatSimilarityPercent(null)).toBe("—");
    expect(parseSkillFilterInput("React, Node.js, react,  PostgreSQL ")).toEqual([
      "React",
      "Node.js",
      "PostgreSQL",
    ]);
  });
});
