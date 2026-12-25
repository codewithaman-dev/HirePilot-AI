import { z } from "zod";

import {
  agentRunRequestSchema,
  agentRunResponseSchema,
  agentSseDeltaPayloadSchema,
  agentSseDonePayloadSchema,
  agentSseErrorPayloadSchema,
  agentSseStatusPayloadSchema,
  agentToolsListResponseSchema,
  approvalCheckpointItemSchema,
  candidateCardItemSchema,
  toolActivityItemSchema,
  type AgentIntent,
  type AgentRunRequest,
  type AgentRunResponse,
  type AgentSseDonePayload,
  type AgentSseErrorPayload,
  type AgentSseStatusPayload,
  type AgentToolsListResponse,
  type ApprovalCheckpointItem,
  type CandidateCardItem,
  type ToolActivityItem,
  type ToolStepStatus,
} from "@/lib/agent-types";
import { ApiError, apiRequest } from "@/lib/api";
import {
  parseSseChunk,
  type ParsedSseEvent,
} from "@/lib/assistant-api";
import { env } from "@/lib/env";
import {
  citationSourceSchema,
  type CitationSource,
} from "@/lib/phase5-types";
import { createClient } from "@/lib/supabase/client";

export interface AgentRequestOptions {
  organizationId?: string;
  accessToken?: string;
  signal?: AbortSignal;
}

export const agentQueryKeys = {
  all: ["agent"] as const,
  tools: (organizationId?: string) =>
    ["agent", "tools", organizationId ?? "no-org"] as const,
};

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

export interface StreamAgentCallbacks {
  organizationId?: string;
  accessToken?: string;
  signal?: AbortSignal;
  onStatus?: (payload: AgentSseStatusPayload) => void;
  onToolStart?: (item: ToolActivityItem) => void;
  onToolEnd?: (item: ToolActivityItem) => void;
  onCandidates?: (candidates: CandidateCardItem[]) => void;
  onApproval?: (approval: ApprovalCheckpointItem) => void;
  onSources?: (sources: CitationSource[]) => void;
  onDelta?: (text: string) => void;
  onDone?: (payload: AgentSseDonePayload) => void;
  onError?: (error: AgentSseErrorPayload) => void;
}

/**
 * Pure SSE frame dispatcher for the LangGraph agent stream. Kept pure so unit
 * tests can verify every event type without mocking ReadableStream.
 */
export function dispatchAgentSseEvent(
  evt: ParsedSseEvent,
  callbacks: Pick<
    StreamAgentCallbacks,
    | "onStatus"
    | "onToolStart"
    | "onToolEnd"
    | "onCandidates"
    | "onApproval"
    | "onSources"
    | "onDelta"
    | "onDone"
    | "onError"
  >
): void {
  let json: unknown = null;
  try {
    json = JSON.parse(evt.data);
  } catch {
    json = null;
  }

  switch (evt.event) {
    case "status": {
      const parsed = agentSseStatusPayloadSchema.safeParse(json ?? {});
      if (parsed.success) {
        callbacks.onStatus?.(parsed.data);
      } else if (evt.data.trim()) {
        callbacks.onStatus?.({ message: evt.data.trim() });
      }
      return;
    }

    case "tool_start":
    case "tool_end": {
      const candidate =
        json && typeof json === "object" && "tool" in json
          ? (json as { tool: unknown }).tool
          : json;
      const parsed = toolActivityItemSchema.safeParse(candidate);
      if (parsed.success) {
        if (evt.event === "tool_start") {
          callbacks.onToolStart?.({
            ...parsed.data,
            status: parsed.data.status || "running",
          });
        } else {
          callbacks.onToolEnd?.(parsed.data);
        }
      }
      return;
    }

    case "candidates": {
      const rawArray = Array.isArray(json)
        ? json
        : json && typeof json === "object" && "candidate_cards" in json
          ? (json as { candidate_cards: unknown }).candidate_cards
          : json && typeof json === "object" && "candidates" in json
            ? (json as { candidates: unknown }).candidates
            : [];
      const parsed = z.array(candidateCardItemSchema).safeParse(rawArray);
      if (parsed.success) {
        callbacks.onCandidates?.(parsed.data);
      }
      return;
    }

    case "approval": {
      const rawList = Array.isArray(json)
        ? json
        : json && typeof json === "object" && "approval_requests" in json
          ? (json as { approval_requests: unknown }).approval_requests
          : json && typeof json === "object" && "approval" in json
            ? [(json as { approval: unknown }).approval]
            : json !== null
              ? [json]
              : [];
      const parsedList = z.array(approvalCheckpointItemSchema).safeParse(rawList);
      if (parsedList.success) {
        for (const item of parsedList.data) {
          callbacks.onApproval?.(item);
        }
      }
      return;
    }

    case "sources": {
      const rawArray = Array.isArray(json)
        ? json
        : json && typeof json === "object" && "sources" in json
          ? (json as { sources: unknown }).sources
          : [];
      const parsed = z.array(citationSourceSchema).safeParse(rawArray);
      if (parsed.success) {
        callbacks.onSources?.(parsed.data);
      }
      return;
    }

    case "delta": {
      if (json !== null) {
        const parsed = agentSseDeltaPayloadSchema.safeParse(json);
        if (parsed.success) {
          const text =
            parsed.data.text ??
            parsed.data.delta ??
            parsed.data.content ??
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

    case "done": {
      const parsed = agentSseDonePayloadSchema.safeParse(json ?? {});
      callbacks.onDone?.(parsed.success ? parsed.data : {});
      return;
    }

    case "error": {
      const parsed = agentSseErrorPayloadSchema.safeParse(json ?? {});
      callbacks.onError?.({
        code: parsed.success ? parsed.data.code : "agent_stream_error",
        message:
          (parsed.success
            ? parsed.data.message ?? parsed.data.detail
            : undefined) ?? (evt.data || "Agent execution failed."),
      });
      return;
    }

    default:
      return;
  }
}

/**
 * Streams a LangGraph agent run over fetch + ReadableStream SSE.
 * Uses Authorization Bearer and X-Organization-Id headers (never EventSource).
 */
export async function streamAgentMessage(
  conversationId: string,
  payload: AgentRunRequest,
  callbacks: StreamAgentCallbacks = {}
): Promise<void> {
  const validated = agentRunRequestSchema.parse(payload);
  const token = await resolveStreamAccessToken(callbacks.accessToken);

  if (!token) {
    throw new ApiError({
      status: 401,
      code: "unauthenticated",
      message: "Sign in to use the AI Recruiter Assistant.",
    });
  }

  const headers = new Headers();
  headers.set("Accept", "text/event-stream");
  headers.set("Content-Type", "application/json");
  headers.set("Authorization", `Bearer ${token}`);
  if (callbacks.organizationId) {
    headers.set("X-Organization-Id", callbacks.organizationId);
  }

  const url = `${env.apiUrl}/api/v1/agent/conversations/${encodeURIComponent(conversationId)}/stream`;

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
    if (
      (error instanceof DOMException && error.name === "AbortError") ||
      (error instanceof Error && error.name === "AbortError")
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
    let message = `Agent request failed with status ${response.status}`;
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
      message: "Agent stream response did not include a readable body.",
    });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        if (buffer.trim()) {
          const flushed = parseSseChunk(`${buffer}\n\n`);
          for (const evt of flushed.events) {
            dispatchAgentSseEvent(evt, callbacks);
          }
        }
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const parsed = parseSseChunk(buffer);
      buffer = parsed.rest;
      for (const evt of parsed.events) {
        dispatchAgentSseEvent(evt, callbacks);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export function runAgentMessage(
  conversationId: string,
  payload: AgentRunRequest,
  options: AgentRequestOptions = {}
): Promise<AgentRunResponse> {
  const validated = agentRunRequestSchema.parse(payload);
  return apiRequest(
    `/api/v1/agent/conversations/${encodeURIComponent(conversationId)}/run`,
    {
      method: "POST",
      body: validated,
      schema: agentRunResponseSchema,
      requireAuth: true,
      organizationId: options.organizationId,
      accessToken: options.accessToken,
      signal: options.signal,
    }
  );
}

export function listAgentTools(
  options: AgentRequestOptions = {}
): Promise<AgentToolsListResponse> {
  return apiRequest("/api/v1/agent/tools", {
    schema: agentToolsListResponseSchema,
    requireAuth: true,
    organizationId: options.organizationId,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

/**
 * Merges an incoming tool_start / tool_end item into an ordered list by id.
 */
export function upsertToolActivity(
  existing: readonly ToolActivityItem[],
  incoming: ToolActivityItem
): ToolActivityItem[] {
  const idx = existing.findIndex((item) => item.id === incoming.id);
  if (idx === -1) {
    return [...existing, incoming];
  }
  const next = [...existing];
  next[idx] = { ...existing[idx], ...incoming };
  return next;
}

export function upsertApprovalCheckpoint(
  existing: readonly ApprovalCheckpointItem[],
  incoming: ApprovalCheckpointItem
): ApprovalCheckpointItem[] {
  const idx = existing.findIndex((item) => item.id === incoming.id);
  if (idx === -1) {
    return [...existing, incoming];
  }
  const next = [...existing];
  next[idx] = { ...existing[idx], ...incoming };
  return next;
}

/**
 * Maps API / SSE error codes and HTTP statuses to clear, actionable copy.
 */
export function mapAgentErrorToMessage(error: {
  status?: number;
  code?: string;
  message?: string;
}): { title: string; detail: string; kind: "permission" | "timeout" | "provider" | "validation" | "generic" } {
  const code = (error.code ?? "").toLowerCase();
  const status = error.status ?? 0;
  const rawMessage = (error.message ?? "").trim();

  if (
    status === 403 ||
    code.includes("permission") ||
    code.includes("forbidden") ||
    code === "http_403"
  ) {
    return {
      title: "Permission required",
      detail:
        rawMessage ||
        "Your workspace role cannot run this agent action. Ask an admin or recruiter to continue.",
      kind: "permission",
    };
  }

  if (
    status === 408 ||
    status === 504 ||
    code.includes("timeout") ||
    code.includes("timed_out")
  ) {
    return {
      title: "Agent request timed out",
      detail:
        rawMessage ||
        "The workflow exceeded the execution time limit. Narrow your question or retry.",
      kind: "timeout",
    };
  }

  if (
    status === 422 ||
    status === 400 ||
    code.includes("validation") ||
    code.includes("invalid")
  ) {
    return {
      title: "Invalid request",
      detail:
        rawMessage ||
        "Check the selected candidate, job context, or message parameters and try again.",
      kind: "validation",
    };
  }

  if (
    status === 502 ||
    status === 503 ||
    code.includes("provider") ||
    code.includes("llm") ||
    code.includes("gemini")
  ) {
    return {
      title: "AI provider unavailable",
      detail:
        rawMessage ||
        "The AI service could not complete this turn. Retry in a moment.",
      kind: "provider",
    };
  }

  return {
    title: "Assistant run failed",
    detail: rawMessage || "Unable to complete this assistant request. Try again.",
    kind: "generic",
  };
}

export function formatToolNameLabel(toolName: string): string {
  return toolName
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function formatAgentIntentLabel(intent: AgentIntent): string {
  switch (intent) {
    case "candidate_search":
      return "Candidate search";
    case "job_matching":
      return "Job matching";
    case "resume_qa":
      return "Resume Q&A";
    case "candidate_summary":
      return "Profile summary";
    case "candidate_comparison":
      return "Candidate comparison";
    case "interview_scheduling":
      return "Interview scheduling";
    case "approval_request":
      return "Approval request";
    case "general":
    default:
      return "Assistant";
  }
}

export function getToolStatusMeta(status: ToolStepStatus): {
  label: string;
  tone: "teal" | "indigo" | "amber" | "red" | "slate";
} {
  switch (status) {
    case "completed":
      return { label: "Completed", tone: "teal" };
    case "running":
      return { label: "Running", tone: "indigo" };
    case "awaiting_approval":
      return { label: "Awaiting approval", tone: "amber" };
    case "blocked":
      return { label: "Blocked", tone: "red" };
    case "failed":
      return { label: "Failed", tone: "red" };
    case "timed_out":
      return { label: "Timed out", tone: "red" };
    case "pending":
    default:
      return { label: "Pending", tone: "slate" };
  }
}

export const AGENT_STARTER_PROMPTS = [
  {
    id: "search-candidates",
    title: "Search matching candidates",
    prompt:
      "Search for candidates with Python, FastAPI, and PostgreSQL experience.",
  },
  {
    id: "job-matching",
    title: "Match candidates to a job",
    prompt:
      "Match candidates against the selected job description and rank top fits with gaps.",
  },
  {
    id: "resume-qa",
    title: "Grounded resume Q&A",
    prompt:
      "What production React and TypeScript projects are documented in the indexed resumes? Cite evidence.",
  },
  {
    id: "compare-candidates",
    title: "Compare top candidates",
    prompt:
      "Compare the two strongest matching candidates on backend architecture, skills, and missing requirements.",
  },
  {
    id: "summarize-profile",
    title: "Summarize a candidate",
    prompt:
      "Summarize the selected candidate's experience, core skills, and standout technical work.",
  },
  {
    id: "schedule-interview",
    title: "Draft interview scheduling",
    prompt:
      "Check calendar availability and prepare an interview approval request for the selected candidate.",
  },
] as const;
