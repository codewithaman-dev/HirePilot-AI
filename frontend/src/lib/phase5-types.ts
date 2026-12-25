import { z } from "zod";

export const EVIDENCE_STATUSES = [
  "grounded",
  "partial",
  "partial_evidence",
  "insufficient_evidence",
  "error",
] as const;

export type EvidenceStatus = (typeof EVIDENCE_STATUSES)[number];

export const RAG_INDEX_STATUSES = [
  "not_indexed",
  "indexing",
  "indexed",
  "failed",
  "skipped",
] as const;

export type RagIndexStatus = (typeof RAG_INDEX_STATUSES)[number];

export const ragStatusResponseSchema = z.object({
  total_resumes: z.number().int().min(0).default(0),
  indexed_resumes: z.number().int().min(0).default(0),
  not_indexed_resumes: z.number().int().min(0).default(0),
  failed_resumes: z.number().int().min(0).default(0),
  total_chunks: z.number().int().min(0).default(0),
  embedding_model: z.string().default("gemini-embedding-001"),
  embedding_dimensions: z.number().int().positive().default(768),
  last_indexed_at: z.string().nullable().optional(),
});

export type RagStatusResponse = z.infer<typeof ragStatusResponseSchema>;

export const ragIndexResponseSchema = z.object({
  resume_id: z.string(),
  candidate_id: z.string().nullable().optional(),
  status: z.string().default("indexed"),
  chunks_created: z.number().int().min(0).optional(),
  chunks_count: z.number().int().min(0).optional(),
  embedding_model: z.string().optional(),
  embedding_dimensions: z.number().int().positive().optional(),
  error: z.string().nullable().optional(),
  skipped: z.boolean().optional(),
});

export type RagIndexResponse = z.infer<typeof ragIndexResponseSchema>;

export const ragIndexAllRequestSchema = z.object({
  force: z.boolean().optional(),
  limit: z.number().int().min(1).max(200).optional(),
});

export type RagIndexAllRequest = z.infer<typeof ragIndexAllRequestSchema>;

export const ragIndexAllResponseSchema = z.object({
  indexed: z.number().int().min(0).default(0),
  failed: z.number().int().min(0).default(0),
  skipped: z.number().int().min(0).default(0),
  total_chunks: z.number().int().min(0).default(0),
  embedding_model: z.string().default("gemini-embedding-001"),
  embedding_dimensions: z.number().int().positive().default(768),
  results: z.array(ragIndexResponseSchema).default([]),
});

export type RagIndexAllResponse = z.infer<typeof ragIndexAllResponseSchema>;

export const citationSourceSchema = z
  .object({
    citation_number: z.number().int().min(1).optional(),
    citation_index: z.number().int().min(1).optional(),
    chunk_id: z.string().optional(),
    id: z.string().optional(),
    resume_id: z.string().nullable().optional(),
    candidate_id: z.string().nullable().optional(),
    candidate_name: z.string().nullable().optional(),
    candidate_title: z.string().nullable().optional(),
    resume_file_name: z.string().nullable().optional(),
    chunk_index: z.number().int().min(0).optional(),
    chunk_text: z.string().optional(),
    content: z.string().optional(),
    excerpt: z.string().optional(),
    similarity: z.number().min(-1).max(2).nullable().optional(),
    score: z.number().min(-1).max(2).nullable().optional(),
    embedding_model: z.string().nullable().optional(),
    embedding_dimensions: z.number().int().positive().nullable().optional(),
    skills: z.array(z.string()).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .transform((val) => ({
    ...val,
    citation_number: val.citation_number ?? val.citation_index,
    chunk_id: val.chunk_id ?? val.id,
    chunk_text: val.chunk_text ?? val.content ?? val.excerpt ?? "",
    similarity: val.similarity ?? val.score ?? null,
  }));

export type CitationSource = z.infer<typeof citationSourceSchema>;

export const ragSearchRequestSchema = z.object({
  query: z.string().trim().min(1).max(2000),
  top_k: z.number().int().min(1).max(30).default(8),
  min_similarity: z.number().min(0).max(1).default(0.25),
  candidate_id: z.string().nullable().optional(),
  resume_id: z.string().nullable().optional(),
  job_id: z.string().nullable().optional(),
  skills: z.array(z.string().trim().min(1)).optional(),
});

export type RagSearchRequest = z.infer<typeof ragSearchRequestSchema>;

export const ragSearchResponseSchema = z.object({
  query: z.string(),
  results: z.array(citationSourceSchema).default([]),
  total: z.number().int().min(0).default(0),
  embedding_model: z.string().default("gemini-embedding-001"),
  embedding_dimensions: z.number().int().positive().default(768),
  latency_ms: z.number().min(0).nullable().optional(),
});

export type RagSearchResponse = z.infer<typeof ragSearchResponseSchema>;

export const conversationSummarySchema = z.object({
  id: z.string(),
  organization_id: z.string().optional(),
  user_id: z.string().optional(),
  title: z.string().min(1).default("New chat"),
  context_candidate_id: z.string().nullable().optional(),
  context_job_id: z.string().nullable().optional(),
  message_count: z.number().int().min(0).optional(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
});

export type ConversationSummary = z.infer<typeof conversationSummarySchema>;

export const conversationListResponseSchema = z
  .union([
    z.array(conversationSummarySchema),
    z.object({
      items: z.array(conversationSummarySchema).default([]),
      total: z.number().int().min(0).optional(),
    }),
  ])
  .transform((value) => {
    if (Array.isArray(value)) {
      return { items: value, total: value.length };
    }
    return {
      items: value.items,
      total: value.total ?? value.items.length,
    };
  });

export type ConversationListResponse = z.infer<
  typeof conversationListResponseSchema
>;

export const assistantMessageSchema = z
  .object({
    id: z.string(),
    conversation_id: z.string().optional(),
    organization_id: z.string().optional(),
    role: z.enum(["user", "assistant", "system"]),
    content: z.string().default(""),
    evidence_status: z.enum(EVIDENCE_STATUSES).nullable().optional(),
    explicit_evidence: z.array(z.string()).optional(),
    interpretation: z.array(z.string()).optional(),
    sources: z.array(citationSourceSchema).optional(),
    citations: z.array(citationSourceSchema).optional(),
    retrieved_chunks_count: z.number().int().min(0).optional(),
    model_version: z.string().nullable().optional(),
    embedding_model: z.string().nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
    created_at: z.string().optional(),
  })
  .transform((msg) => {
    const metaExplicit = Array.isArray(msg.metadata?.explicit_evidence)
      ? msg.metadata.explicit_evidence.filter(
          (item): item is string => typeof item === "string"
        )
      : undefined;
    const metaInterpretation = Array.isArray(msg.metadata?.interpretation)
      ? msg.metadata.interpretation.filter(
          (item): item is string => typeof item === "string"
        )
      : undefined;
    const rawMetaStatus = msg.metadata?.evidence_status;
    const metaStatus =
      typeof rawMetaStatus === "string" &&
      (EVIDENCE_STATUSES as readonly string[]).includes(rawMetaStatus)
        ? (rawMetaStatus as EvidenceStatus)
        : undefined;

    return {
      ...msg,
      evidence_status: msg.evidence_status ?? metaStatus ?? null,
      explicit_evidence: msg.explicit_evidence ?? metaExplicit ?? [],
      interpretation: msg.interpretation ?? metaInterpretation ?? [],
      sources: msg.sources ?? msg.citations ?? [],
    };
  });

export type AssistantMessage = z.infer<typeof assistantMessageSchema>;

export const conversationDetailResponseSchema = z.object({
  conversation: conversationSummarySchema,
  messages: z.array(assistantMessageSchema).default([]),
});

export type ConversationDetailResponse = z.infer<
  typeof conversationDetailResponseSchema
>;

export const conversationCreateRequestSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  context_candidate_id: z.string().nullable().optional(),
  context_job_id: z.string().nullable().optional(),
});

export type ConversationCreateRequest = z.infer<
  typeof conversationCreateRequestSchema
>;

export const conversationUpdateRequestSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
});

export type ConversationUpdateRequest = z.infer<
  typeof conversationUpdateRequestSchema
>;

export const conversationDeleteResponseSchema = z.object({
  deleted: z.boolean().default(true),
  id: z.string(),
});

export type ConversationDeleteResponse = z.infer<
  typeof conversationDeleteResponseSchema
>;

export const assistantSendMessageRequestSchema = z.object({
  content: z.string().trim().min(1).max(4000),
  top_k: z.number().int().min(1).max(30).optional(),
  min_similarity: z.number().min(0).max(1).optional(),
  candidate_id: z.string().nullable().optional(),
  resume_id: z.string().nullable().optional(),
  job_id: z.string().nullable().optional(),
  skills: z.array(z.string().trim().min(1)).optional(),
});

export type AssistantSendMessageRequest = z.infer<
  typeof assistantSendMessageRequestSchema
>;

export const assistantSendMessageResponseSchema = z.object({
  conversation: conversationSummarySchema,
  user_message: assistantMessageSchema,
  assistant_message: assistantMessageSchema,
  sources: z.array(citationSourceSchema).default([]),
});

export type AssistantSendMessageResponse = z.infer<
  typeof assistantSendMessageResponseSchema
>;

export const sseDonePayloadSchema = z.object({
  conversation: conversationSummarySchema.optional(),
  user_message: assistantMessageSchema.optional(),
  assistant_message: assistantMessageSchema.optional(),
  sources: z.array(citationSourceSchema).optional(),
  evidence_status: z.enum(EVIDENCE_STATUSES).nullable().optional(),
});

export type SseDonePayload = z.infer<typeof sseDonePayloadSchema>;
