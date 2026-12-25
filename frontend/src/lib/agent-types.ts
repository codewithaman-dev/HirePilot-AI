import { z } from "zod";

import {
  EVIDENCE_STATUSES,
  assistantMessageSchema,
  citationSourceSchema,
  conversationSummarySchema,
  type AssistantMessage,
  type CitationSource,
} from "@/lib/phase5-types";
import { APPROVAL_STATUSES } from "@/lib/phase6-types";

export const AGENT_INTENTS = [
  "candidate_search",
  "job_matching",
  "resume_qa",
  "candidate_summary",
  "candidate_comparison",
  "interview_scheduling",
  "approval_request",
  "general",
] as const;

export type AgentIntent = (typeof AGENT_INTENTS)[number];

export const TOOL_STEP_STATUSES = [
  "pending",
  "running",
  "completed",
  "awaiting_approval",
  "blocked",
  "failed",
  "timed_out",
] as const;

export type ToolStepStatus = (typeof TOOL_STEP_STATUSES)[number];

export const toolActivityItemSchema = z.object({
  id: z.string().min(1),
  tool_name: z.string().min(1),
  status: z.enum(TOOL_STEP_STATUSES).default("running"),
  requires_approval: z.boolean().default(false),
  arguments_summary: z.record(z.string(), z.unknown()).default({}),
  result_summary: z.record(z.string(), z.unknown()).default({}),
  error: z.string().nullable().optional(),
  duration_ms: z.number().min(0).nullable().optional(),
  approval_request_id: z.string().nullable().optional(),
  retries: z.number().int().min(0).default(0),
  is_mock: z.boolean().default(false),
  provider: z.string().nullable().optional(),
});

export type ToolActivityItem = z.infer<typeof toolActivityItemSchema>;

export const candidateCardItemSchema = z.object({
  id: z.string().min(1),
  full_name: z.string().min(1),
  current_title: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  years_experience: z.number().min(0).nullable().optional(),
  pipeline_stage: z.string().nullable().optional(),
  skills: z.array(z.string()).default([]),
  match_score: z.number().min(0).max(100).nullable().optional(),
  summary: z.string().nullable().optional(),
});

export type CandidateCardItem = z.infer<typeof candidateCardItemSchema>;

export const approvalCheckpointItemSchema = z.object({
  id: z.string().min(1),
  action_type: z.string().min(1),
  target_entity_type: z.string().default("candidate"),
  target_entity_id: z.string().nullable().optional(),
  target_label: z.string().nullable().optional(),
  status: z.enum(APPROVAL_STATUSES).default("pending"),
  rationale: z.string().nullable().optional(),
  payload_preview: z.record(z.string(), z.unknown()).default({}),
  is_mock_provider: z.boolean().default(false),
  provider: z.string().nullable().optional(),
});

export type ApprovalCheckpointItem = z.infer<
  typeof approvalCheckpointItemSchema
>;

export const agentRunRequestSchema = z.object({
  content: z.string().trim().min(1).max(4000),
  candidate_id: z.string().nullable().optional(),
  job_id: z.string().nullable().optional(),
  top_k: z.number().int().min(1).max(30).optional(),
  min_similarity: z.number().min(0).max(1).optional(),
});

export type AgentRunRequest = z.infer<typeof agentRunRequestSchema>;

export const agentRunResponseSchema = z.object({
  conversation: conversationSummarySchema,
  user_message: assistantMessageSchema,
  assistant_message: assistantMessageSchema,
  intent: z.enum(AGENT_INTENTS).default("general"),
  tool_activity: z.array(toolActivityItemSchema).default([]),
  candidate_cards: z.array(candidateCardItemSchema).default([]),
  sources: z.array(citationSourceSchema).default([]),
  approval_requests: z.array(approvalCheckpointItemSchema).default([]),
  execution_stats: z.record(z.string(), z.unknown()).default({}),
});

export type AgentRunResponse = z.infer<typeof agentRunResponseSchema>;

export const agentToolInfoSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(""),
  requires_approval: z.boolean().default(false),
  allowed_roles: z.array(z.string()).default([]),
  provider_mode: z.string().default("live"),
  provider: z.string().nullable().optional(),
});

export type AgentToolInfo = z.infer<typeof agentToolInfoSchema>;

export const agentToolsListResponseSchema = z
  .union([
    z.array(agentToolInfoSchema),
    z.object({
      tools: z.array(agentToolInfoSchema).optional(),
      items: z.array(agentToolInfoSchema).optional(),
    }),
  ])
  .transform((value) => {
    if (Array.isArray(value)) {
      return { tools: value };
    }
    return { tools: value.tools ?? value.items ?? [] };
  });

export type AgentToolsListResponse = z.infer<
  typeof agentToolsListResponseSchema
>;

export const agentSseStatusPayloadSchema = z.object({
  step: z.string().optional(),
  stage: z.string().optional(),
  node: z.string().optional(),
  intent: z.enum(AGENT_INTENTS).optional(),
  message: z.string().optional(),
});

export type AgentSseStatusPayload = z.infer<typeof agentSseStatusPayloadSchema>;

export const agentSseDeltaPayloadSchema = z.object({
  text: z.string().optional(),
  delta: z.string().optional(),
  content: z.string().optional(),
});

export const agentSseErrorPayloadSchema = z.object({
  code: z.string().optional(),
  message: z.string().optional(),
  detail: z.string().optional(),
});

export type AgentSseErrorPayload = {
  code?: string;
  message: string;
};

export const agentSseDonePayloadSchema = z.object({
  conversation: conversationSummarySchema.optional(),
  user_message: assistantMessageSchema.optional(),
  assistant_message: assistantMessageSchema.optional(),
  intent: z.enum(AGENT_INTENTS).optional(),
  tool_activity: z.array(toolActivityItemSchema).optional(),
  candidate_cards: z.array(candidateCardItemSchema).optional(),
  sources: z.array(citationSourceSchema).optional(),
  approval_requests: z.array(approvalCheckpointItemSchema).optional(),
  execution_stats: z.record(z.string(), z.unknown()).optional(),
  evidence_status: z.enum(EVIDENCE_STATUSES).nullable().optional(),
});

export type AgentSseDonePayload = z.infer<typeof agentSseDonePayloadSchema>;

export interface AgentMessageExtras {
  intent?: AgentIntent | null;
  tool_activity?: ToolActivityItem[];
  candidate_cards?: CandidateCardItem[];
  approval_requests?: ApprovalCheckpointItem[];
  error_message?: string | null;
  sources?: CitationSource[];
}

/**
 * Extracts structured agent payload extras stored in a persisted assistant
 * message's metadata, validating each item with Zod so malformed metadata
 * never crashes the message list.
 */
export function extractAgentExtrasFromMetadata(
  message: Pick<AssistantMessage, "metadata">
): AgentMessageExtras {
  const meta = message.metadata;
  if (!meta) return {};

  const parsedIntent =
    typeof meta.intent === "string" &&
    (AGENT_INTENTS as readonly string[]).includes(meta.intent)
      ? (meta.intent as AgentIntent)
      : null;

  const toolActivityParsed = Array.isArray(meta.tool_activity)
    ? z.array(toolActivityItemSchema).safeParse(meta.tool_activity)
    : null;

  const candidatesParsed = Array.isArray(meta.candidate_cards)
    ? z.array(candidateCardItemSchema).safeParse(meta.candidate_cards)
    : null;

  const approvalsParsed = Array.isArray(meta.approval_requests)
    ? z.array(approvalCheckpointItemSchema).safeParse(meta.approval_requests)
    : null;

  const errorMessage =
    typeof meta.error_message === "string"
      ? meta.error_message
      : typeof meta.error === "string"
        ? meta.error
        : null;

  return {
    intent: parsedIntent,
    tool_activity: toolActivityParsed?.success ? toolActivityParsed.data : [],
    candidate_cards: candidatesParsed?.success ? candidatesParsed.data : [],
    approval_requests: approvalsParsed?.success ? approvalsParsed.data : [],
    error_message: errorMessage,
  };
}
