import { z } from "zod";

import { ApiError, apiRequest } from "@/lib/api";
import { env } from "@/lib/env";
import {
  assistantSendMessageRequestSchema,
  assistantSendMessageResponseSchema,
  citationSourceSchema,
  conversationCreateRequestSchema,
  conversationDeleteResponseSchema,
  conversationDetailResponseSchema,
  conversationListResponseSchema,
  conversationSummarySchema,
  conversationUpdateRequestSchema,
  ragIndexAllRequestSchema,
  ragIndexAllResponseSchema,
  ragIndexResponseSchema,
  ragSearchRequestSchema,
  ragSearchResponseSchema,
  ragStatusResponseSchema,
  sseDonePayloadSchema,
  type AssistantSendMessageRequest,
  type AssistantSendMessageResponse,
  type CitationSource,
  type ConversationCreateRequest,
  type ConversationDeleteResponse,
  type ConversationDetailResponse,
  type ConversationListResponse,
  type ConversationSummary,
  type ConversationUpdateRequest,
  type EvidenceStatus,
  type RagIndexAllRequest,
  type RagIndexAllResponse,
  type RagIndexResponse,
  type RagSearchRequest,
  type RagSearchResponse,
  type RagStatusResponse,
  type SseDonePayload,
} from "@/lib/phase5-types";
import { createClient } from "@/lib/supabase/client";

export interface AssistantRequestOptions {
  organizationId?: string;
  accessToken?: string;
  signal?: AbortSignal;
}

export const assistantQueryKeys = {
  all: ["assistant"] as const,
  ragStatus: (organizationId?: string) =>
    ["rag", "status", organizationId ?? "no-org"] as const,
  conversations: (organizationId?: string) =>
    ["assistant", "conversations", organizationId ?? "no-org"] as const,
  conversation: (organizationId: string | undefined, id: string) =>
    ["assistant", "conversation", organizationId ?? "no-org", id] as const,
};

export interface ParsedSseEvent {
  event: string;
  data: string;
}

/**
 * Pure SSE frame parser that safely handles split chunks across stream
 * boundaries, CRLF line endings, comments, and multi-line `data:` fields.
 */
export function parseSseChunk(buffer: string): {
  events: ParsedSseEvent[];
  rest: string;
} {
  const normalized = buffer.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = normalized.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: ParsedSseEvent[] = [];

  for (const block of blocks) {
    if (!block.trim()) continue;

    let eventName = "message";
    const dataLines: string[] = [];

    for (const line of block.split("\n")) {
      if (line.startsWith(":")) continue;
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim() || "message";
      } else if (line.startsWith("data:")) {
        const value = line.slice(5);
        dataLines.push(value.startsWith(" ") ? value.slice(1) : value);
      }
    }

    if (dataLines.length > 0) {
      events.push({ event: eventName, data: dataLines.join("\n") });
    }
  }

  return { events, rest };
}

async function resolveStreamAccessToken(
  explicitToken?: string
): Promise<string | null> {
  if (explicitToken !== undefined) {
    return explicitToken.trim() || null;
  }
  if (typeof window === "undefined") {
    return null;
  }
  const supabase = createClient();
  if (!supabase) {
    return null;
  }
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

const sseDeltaSchema = z.object({
  text: z.string().optional(),
  delta: z.string().optional(),
  content: z.string().optional(),
});

const sseErrorSchema = z.object({
  code: z.string().optional(),
  message: z.string().optional(),
  detail: z.string().optional(),
});

export interface StreamAssistantCallbacks {
  organizationId?: string;
  accessToken?: string;
  signal?: AbortSignal;
  onSources?: (sources: CitationSource[]) => void;
  onDelta?: (text: string) => void;
  onDone?: (payload: SseDonePayload) => void;
  onError?: (error: { code?: string; message: string }) => void;
}

/**
 * Streams an assistant response via fetch + ReadableStream + TextDecoder.
 * Uses Bearer Authorization and X-Organization-Id headers (never EventSource).
 */
export async function streamAssistantMessage(
  conversationId: string,
  payload: AssistantSendMessageRequest,
  callbacks: StreamAssistantCallbacks = {}
): Promise<void> {
  const validated = assistantSendMessageRequestSchema.parse(payload);
  const token = await resolveStreamAccessToken(callbacks.accessToken);

  if (!token) {
    throw new ApiError({
      status: 401,
      code: "unauthenticated",
      message: "Sign in to chat with the AI Recruiter Assistant.",
    });
  }

  const headers = new Headers();
  headers.set("Accept", "text/event-stream");
  headers.set("Content-Type", "application/json");
  headers.set("Authorization", `Bearer ${token}`);
  if (callbacks.organizationId) {
    headers.set("X-Organization-Id", callbacks.organizationId);
  }

  const url = `${env.apiUrl}/api/v1/assistant/conversations/${encodeURIComponent(conversationId)}/stream`;

  if (callbacks.signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(validated),
      signal: callbacks.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    if (
      error instanceof Error &&
      error.name === "AbortError"
    ) {
      throw error;
    }
    throw new ApiError({
      status: 0,
      code: "network_error",
      message:
        error instanceof Error
          ? `Unable to reach HirePilot API (${error.message})`
          : "Unable to reach HirePilot API.",
    });
  }

  if (!response.ok) {
    let message = `Streaming request failed with status ${response.status}`;
    let code = `http_${response.status}`;
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const json = (await response.json().catch(() => null)) as
        | { error?: { code?: string; message?: string }; detail?: string }
        | null;
      if (json?.error?.message) message = json.error.message;
      else if (typeof json?.detail === "string") message = json.detail;
      if (json?.error?.code) code = json.error.code;
    }
    throw new ApiError({
      status: response.status,
      code,
      message,
      requestId: response.headers.get("X-Request-ID") ?? undefined,
    });
  }

  if (!response.body) {
    throw new ApiError({
      status: response.status,
      code: "missing_stream_body",
      message: "Assistant stream response did not include a readable body.",
    });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const handleEvent = (evt: ParsedSseEvent) => {
    let json: unknown = null;
    try {
      json = JSON.parse(evt.data);
    } catch {
      json = null;
    }

    if (evt.event === "sources") {
      const rawArray = Array.isArray(json)
        ? json
        : json && typeof json === "object" && "sources" in json
          ? (json as { sources: unknown }).sources
          : [];
      const parsedSources = z.array(citationSourceSchema).safeParse(rawArray);
      if (parsedSources.success) {
        callbacks.onSources?.(parsedSources.data);
      }
      return;
    }

    if (evt.event === "delta") {
      if (json !== null) {
        const parsedDelta = sseDeltaSchema.safeParse(json);
        if (parsedDelta.success) {
          const text =
            parsedDelta.data.text ??
            parsedDelta.data.delta ??
            parsedDelta.data.content ??
            "";
          if (text) callbacks.onDelta?.(text);
          return;
        }
      }
      if (evt.data) {
        callbacks.onDelta?.(evt.data);
      }
      return;
    }

    if (evt.event === "done") {
      const parsedDone = sseDonePayloadSchema.safeParse(json ?? {});
      callbacks.onDone?.(parsedDone.success ? parsedDone.data : {});
      return;
    }

    if (evt.event === "error") {
      const parsedErr = sseErrorSchema.safeParse(json ?? {});
      callbacks.onError?.({
        code: parsedErr.success ? parsedErr.data.code : "stream_error",
        message:
          (parsedErr.success
            ? parsedErr.data.message ?? parsedErr.data.detail
            : undefined) ??
          (evt.data || "Assistant streaming failed."),
      });
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        if (buffer.trim()) {
          const flushed = parseSseChunk(`${buffer}\n\n`);
          for (const evt of flushed.events) {
            handleEvent(evt);
          }
        }
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const parsed = parseSseChunk(buffer);
      buffer = parsed.rest;
      for (const evt of parsed.events) {
        handleEvent(evt);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export function getRagStatus(
  options: AssistantRequestOptions = {}
): Promise<RagStatusResponse> {
  return apiRequest("/api/v1/rag/status", {
    schema: ragStatusResponseSchema,
    requireAuth: true,
    organizationId: options.organizationId,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

export function indexAllResumes(
  payload: RagIndexAllRequest = {},
  options: AssistantRequestOptions = {}
): Promise<RagIndexAllResponse> {
  const validated = ragIndexAllRequestSchema.parse(payload);
  return apiRequest("/api/v1/rag/index-all", {
    method: "POST",
    body: validated,
    schema: ragIndexAllResponseSchema,
    requireAuth: true,
    organizationId: options.organizationId,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

export function indexSingleResume(
  resumeId: string,
  options: AssistantRequestOptions & { force?: boolean } = {}
): Promise<RagIndexResponse> {
  return apiRequest(
    `/api/v1/rag/resumes/${encodeURIComponent(resumeId)}/index`,
    {
      method: "POST",
      body: options.force ? { force: true } : undefined,
      schema: ragIndexResponseSchema,
      requireAuth: true,
      organizationId: options.organizationId,
      accessToken: options.accessToken,
      signal: options.signal,
    }
  );
}

export function searchResumesSemantically(
  payload: RagSearchRequest,
  options: AssistantRequestOptions = {}
): Promise<RagSearchResponse> {
  const validated = ragSearchRequestSchema.parse(payload);
  return apiRequest("/api/v1/rag/search", {
    method: "POST",
    body: validated,
    schema: ragSearchResponseSchema,
    requireAuth: true,
    organizationId: options.organizationId,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

export function listConversations(
  options: AssistantRequestOptions = {}
): Promise<ConversationListResponse> {
  return apiRequest("/api/v1/assistant/conversations", {
    schema: conversationListResponseSchema,
    requireAuth: true,
    organizationId: options.organizationId,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

export function createConversation(
  payload: ConversationCreateRequest = {},
  options: AssistantRequestOptions = {}
): Promise<ConversationSummary> {
  const validated = conversationCreateRequestSchema.parse(payload);
  return apiRequest("/api/v1/assistant/conversations", {
    method: "POST",
    body: validated,
    schema: conversationSummarySchema,
    requireAuth: true,
    organizationId: options.organizationId,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

export function getConversation(
  conversationId: string,
  options: AssistantRequestOptions = {}
): Promise<ConversationDetailResponse> {
  return apiRequest(
    `/api/v1/assistant/conversations/${encodeURIComponent(conversationId)}`,
    {
      schema: conversationDetailResponseSchema,
      requireAuth: true,
      organizationId: options.organizationId,
      accessToken: options.accessToken,
      signal: options.signal,
    }
  );
}

export function renameConversation(
  conversationId: string,
  payload: ConversationUpdateRequest,
  options: AssistantRequestOptions = {}
): Promise<ConversationSummary> {
  const validated = conversationUpdateRequestSchema.parse(payload);
  return apiRequest(
    `/api/v1/assistant/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: "PATCH",
      body: validated,
      schema: conversationSummarySchema,
      requireAuth: true,
      organizationId: options.organizationId,
      accessToken: options.accessToken,
      signal: options.signal,
    }
  );
}

export function deleteConversation(
  conversationId: string,
  options: AssistantRequestOptions = {}
): Promise<ConversationDeleteResponse> {
  return apiRequest(
    `/api/v1/assistant/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: "DELETE",
      schema: conversationDeleteResponseSchema,
      requireAuth: true,
      organizationId: options.organizationId,
      accessToken: options.accessToken,
      signal: options.signal,
    }
  );
}

export function sendAssistantMessage(
  conversationId: string,
  payload: AssistantSendMessageRequest,
  options: AssistantRequestOptions = {}
): Promise<AssistantSendMessageResponse> {
  const validated = assistantSendMessageRequestSchema.parse(payload);
  return apiRequest(
    `/api/v1/assistant/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: "POST",
      body: validated,
      schema: assistantSendMessageResponseSchema,
      requireAuth: true,
      organizationId: options.organizationId,
      accessToken: options.accessToken,
      signal: options.signal,
    }
  );
}

export function buildAssistantContextSummary(options: {
  candidateName?: string | null;
  jobTitle?: string | null;
  topK?: number | null;
}): string {
  const parts: string[] = [];
  if (options.candidateName?.trim()) {
    parts.push(`Candidate: ${options.candidateName.trim()}`);
  }
  if (options.jobTitle?.trim()) {
    parts.push(`Job: ${options.jobTitle.trim()}`);
  }
  if (parts.length === 0) {
    return "All indexed resumes";
  }
  if (typeof options.topK === "number" && options.topK > 0) {
    parts.push(`Top ${options.topK} chunks`);
  }
  return parts.join(" · ");
}

export function extractCitedNumbers(text: string): number[] {
  const seen = new Set<number>();
  const matches = text.matchAll(/\[(\d{1,3})\]/g);
  for (const match of matches) {
    const num = Number(match[1]);
    if (Number.isInteger(num) && num >= 1 && !seen.has(num)) {
      seen.add(num);
    }
  }
  return Array.from(seen).sort((a, b) => a - b);
}

export function findCitationByNumber(
  sources: readonly CitationSource[],
  citationNumber: number
): CitationSource | null {
  const explicit = sources.find((s) => s.citation_number === citationNumber);
  if (explicit) return explicit;
  const fallback = sources[citationNumber - 1];
  return fallback ?? null;
}

export function formatSimilarityPercent(
  similarity: number | null | undefined
): string {
  if (typeof similarity !== "number" || !Number.isFinite(similarity)) {
    return "—";
  }
  const clamped = Math.max(0, Math.min(1, similarity));
  return `${Math.round(clamped * 100)}%`;
}

export function parseSkillFilterInput(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(/[\n,]+/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export function getEvidenceStatusMeta(
  status: EvidenceStatus | null | undefined
): { label: string; tone: "teal" | "amber" | "slate" | "red" } {
  switch (status) {
    case "grounded":
      return { label: "Grounded", tone: "teal" };
    case "partial":
    case "partial_evidence":
      return { label: "Partial evidence", tone: "amber" };
    case "insufficient_evidence":
      return { label: "Insufficient evidence", tone: "slate" };
    case "error":
      return { label: "Error", tone: "red" };
    default:
      return { label: "Grounded", tone: "teal" };
  }
}

export const STARTER_PROMPTS = [
  {
    id: "react-node",
    title: "React & Node.js engineers",
    prompt:
      "Which candidates have hands-on React and Node.js production experience? Cite resume evidence.",
  },
  {
    id: "python-fastapi",
    title: "Python & FastAPI builders",
    prompt:
      "Find candidates experienced in Python and FastAPI backend APIs with concrete project details.",
  },
  {
    id: "postgres-docker",
    title: "PostgreSQL & Docker skills",
    prompt:
      "Which candidates show PostgreSQL database work and Docker containerization experience?",
  },
  {
    id: "summarize-projects",
    title: "Summarize candidate projects",
    prompt:
      "Summarize the strongest technical projects across the top matching candidates in this workspace.",
  },
  {
    id: "compare-two",
    title: "Compare two candidates",
    prompt:
      "Compare the two most relevant candidates on technical stack, backend depth, and missing requirements.",
  },
  {
    id: "match-job",
    title: "Match job required skills",
    prompt:
      "Which indexed candidates best satisfy the required skills for the selected job, and what gaps remain?",
  },
] as const;
