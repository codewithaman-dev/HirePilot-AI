"use client";

import { Fragment, useEffect, useRef } from "react";
import {
  AlertCircle,
  BookOpen,
  Bot,
  CheckCircle2,
  Lightbulb,
  Sparkles,
  User,
} from "lucide-react";
import { motion } from "motion/react";

import { ApprovalCheckpointCard } from "@/components/assistant/approval-checkpoint-card";
import { CandidateResultCards } from "@/components/assistant/candidate-result-cards";
import { ToolActivityTimeline } from "@/components/assistant/tool-activity-timeline";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatAgentIntentLabel } from "@/lib/agent-api";
import {
  extractAgentExtrasFromMetadata,
  type AgentIntent,
  type AgentMessageExtras,
  type ApprovalCheckpointItem,
  type CandidateCardItem,
  type ToolActivityItem,
} from "@/lib/agent-types";
import {
  STARTER_PROMPTS,
  getEvidenceStatusMeta,
} from "@/lib/assistant-api";
import type { AssistantMessage, CitationSource } from "@/lib/phase5-types";
import type { ApprovalStatus } from "@/lib/phase6-types";
import { cn } from "@/lib/utils";

export interface StarterPromptOption {
  id: string;
  title: string;
  prompt: string;
}

export interface ChatMessageListProps {
  messages: readonly AssistantMessage[];
  activeMessageId: string | null;
  selectedCitationNumber: number | null;
  isStreaming: boolean;
  streamingText: string;
  streamingSources: readonly CitationSource[];
  streamingStatus?: string | null;
  streamingIntent?: AgentIntent | null;
  streamingToolActivity?: readonly ToolActivityItem[];
  streamingCandidates?: readonly CandidateCardItem[];
  streamingApprovals?: readonly ApprovalCheckpointItem[];
  agentExtrasByMessageId?: Record<string, AgentMessageExtras>;
  canApprove?: boolean;
  organizationId?: string;
  accessToken?: string;
  onApprovalStatusChange?: (approvalId: string, status: ApprovalStatus) => void;
  starterPrompts?: readonly StarterPromptOption[];
  onSelectStarterPrompt: (prompt: string) => void;
  onSelectMessageCitations: (
    messageId: string,
    sources: readonly CitationSource[]
  ) => void;
  onClickCitation: (
    messageId: string,
    citationNumber: number,
    sources: readonly CitationSource[]
  ) => void;
  className?: string;
}

/**
 * Safely renders assistant text with clickable [n] citation pills using React
 * nodes only (zero dangerouslySetInnerHTML).
 */
function CitedText({
  text,
  sources,
  messageId,
  selectedCitationNumber,
  isActiveMessage,
  onClickCitation,
}: {
  text: string;
  sources: readonly CitationSource[];
  messageId: string;
  selectedCitationNumber: number | null;
  isActiveMessage: boolean;
  onClickCitation: (
    messageId: string,
    citationNumber: number,
    sources: readonly CitationSource[]
  ) => void;
}) {
  const segments = text.split(/(\[\d{1,3}\])/g);

  return (
    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
      {segments.map((segment, index) => {
        const match = /^\[(\d{1,3})\]$/.exec(segment);
        if (!match) {
          return <Fragment key={index}>{segment}</Fragment>;
        }
        const citationNum = Number(match[1]);
        const isSelected =
          isActiveMessage && selectedCitationNumber === citationNum;
        const exists =
          sources.some((s) => s.citation_number === citationNum) ||
          citationNum <= sources.length;

        if (!exists) {
          return (
            <span
              key={index}
              className="mx-0.5 inline-flex items-center rounded bg-muted px-1 py-0.5 font-mono text-xs text-muted-foreground tabular-nums"
            >
              {segment}
            </span>
          );
        }

        return (
          <button
            key={index}
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onClickCitation(messageId, citationNum, sources);
            }}
            aria-label={`Open citation ${citationNum}`}
            className={cn(
              "mx-0.5 inline-flex items-center rounded px-1.5 py-0.5 align-baseline font-mono text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
              isSelected
                ? "bg-hp-accent text-white"
                : "bg-hp-accent-soft text-hp-accent-text hover:bg-hp-accent/20"
            )}
          >
            [{citationNum}]
          </button>
        );
      })}
    </p>
  );
}

function EvidenceStatusBadge({
  status,
}: {
  status: AssistantMessage["evidence_status"];
}) {
  if (!status) return null;
  const meta = getEvidenceStatusMeta(status);
  const className =
    meta.tone === "teal"
      ? "border-hp-teal/30 bg-hp-teal-soft text-hp-teal-text"
      : meta.tone === "amber"
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : meta.tone === "red"
          ? "border-red-200 bg-red-50 text-red-700"
          : "border-border bg-muted text-muted-foreground";

  const Icon =
    meta.tone === "teal"
      ? CheckCircle2
      : meta.tone === "red"
        ? AlertCircle
        : BookOpen;

  return (
    <Badge variant="outline" className={cn("h-5 gap-1 text-xs", className)}>
      <Icon className="size-3" aria-hidden="true" />
      {meta.label}
    </Badge>
  );
}

export function ChatMessageList({
  messages,
  activeMessageId,
  selectedCitationNumber,
  isStreaming,
  streamingText,
  streamingSources,
  streamingStatus = null,
  streamingIntent = null,
  streamingToolActivity = [],
  streamingCandidates = [],
  streamingApprovals = [],
  agentExtrasByMessageId,
  canApprove = false,
  organizationId,
  accessToken,
  onApprovalStatusChange,
  starterPrompts = STARTER_PROMPTS,
  onSelectStarterPrompt,
  onSelectMessageCitations,
  onClickCitation,
  className,
}: ChatMessageListProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [
    messages.length,
    streamingText,
    streamingToolActivity.length,
    streamingCandidates.length,
    streamingApprovals.length,
  ]);

  const showEmpty = messages.length === 0 && !isStreaming;

  return (
    <ScrollArea className={cn("flex-1 min-h-0", className)}>
      <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-5 sm:px-6">
        {showEmpty ? (
          <div className="space-y-5 py-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-md border border-hp-accent/20 bg-hp-accent-soft px-2.5 py-1 text-xs font-medium text-hp-accent-text">
                <Sparkles className="size-3.5" aria-hidden="true" />
                Grounded recruiting agent
              </div>
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                Search, match, compare, or draft interview workflows
              </h2>
              <p className="text-sm text-muted-foreground">
                Every step runs through typed workspace tools, cites exact
                indexed resume excerpts, and pauses for approval before external
                actions.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {starterPrompts.map((starter) => (
                <button
                  key={starter.id}
                  type="button"
                  onClick={() => onSelectStarterPrompt(starter.prompt)}
                  className="group rounded-lg border border-border bg-card p-3.5 text-left transition-colors hover:border-hp-accent/40 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                >
                  <p className="text-sm font-semibold text-foreground group-hover:text-hp-accent-text">
                    {starter.title}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                    {starter.prompt}
                  </p>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {messages.map((message) => {
          const isUser = message.role === "user";
          const isActive = message.id === activeMessageId;
          const sources = message.sources ?? [];

          if (isUser) {
            return (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex justify-end gap-2.5"
              >
                <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-primary px-4 py-2.5 text-sm leading-relaxed text-white">
                  <p className="whitespace-pre-wrap break-words">
                    {message.content}
                  </p>
                </div>
                <div
                  aria-hidden="true"
                  className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground"
                >
                  <User className="size-3.5" />
                </div>
              </motion.div>
            );
          }

          const metaExtras = extractAgentExtrasFromMetadata(message);
          const stateExtras = agentExtrasByMessageId?.[message.id];
          const intent = stateExtras?.intent ?? metaExtras.intent ?? null;
          const toolActivity =
            stateExtras?.tool_activity && stateExtras.tool_activity.length > 0
              ? stateExtras.tool_activity
              : (metaExtras.tool_activity ?? []);
          const candidateCards =
            stateExtras?.candidate_cards &&
            stateExtras.candidate_cards.length > 0
              ? stateExtras.candidate_cards
              : (metaExtras.candidate_cards ?? []);
          const approvalRequests =
            stateExtras?.approval_requests &&
            stateExtras.approval_requests.length > 0
              ? stateExtras.approval_requests
              : (metaExtras.approval_requests ?? []);
          const errorMessage =
            stateExtras?.error_message ?? metaExtras.error_message ?? null;

          return (
            <motion.article
              key={message.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => {
                if (sources.length > 0) {
                  onSelectMessageCitations(message.id, sources);
                }
              }}
              className={cn(
                "flex gap-2.5",
                sources.length > 0 && "cursor-pointer"
              )}
            >
              <div
                aria-hidden="true"
                className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-hp-accent-soft text-hp-accent-text"
              >
                <Bot className="size-4" />
              </div>

              <div
                className={cn(
                  "min-w-0 flex-1 space-y-3 rounded-xl border bg-card p-4 transition-colors",
                  isActive
                    ? "border-hp-accent/40 shadow-xs"
                    : "border-border"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      HirePilot Assistant
                    </span>
                    {intent && intent !== "general" ? (
                      <Badge
                        variant="accent"
                        className="h-5 px-1.5 text-xs"
                      >
                        {formatAgentIntentLabel(intent)}
                      </Badge>
                    ) : null}
                    <EvidenceStatusBadge status={message.evidence_status} />
                  </div>
                  {sources.length > 0 ? (
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        onSelectMessageCitations(message.id, sources);
                      }}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-hp-accent-text hover:bg-hp-accent-soft tabular-nums"
                    >
                      <BookOpen className="size-3" aria-hidden="true" />
                      {sources.length}{" "}
                      {sources.length === 1 ? "source" : "sources"}
                    </button>
                  ) : null}
                </div>

                {toolActivity.length > 0 ? (
                  <div onClick={(event) => event.stopPropagation()}>
                    <ToolActivityTimeline items={toolActivity} />
                  </div>
                ) : null}

                {errorMessage ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                  >
                    <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <span>{errorMessage}</span>
                  </div>
                ) : null}

                {message.content ? (
                  <CitedText
                    text={message.content}
                    sources={sources}
                    messageId={message.id}
                    selectedCitationNumber={selectedCitationNumber}
                    isActiveMessage={isActive}
                    onClickCitation={onClickCitation}
                  />
                ) : null}

                {candidateCards.length > 0 ? (
                  <div onClick={(event) => event.stopPropagation()}>
                    <CandidateResultCards candidates={candidateCards} />
                  </div>
                ) : null}

                {approvalRequests.length > 0 ? (
                  <div
                    className="space-y-2.5"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {approvalRequests.map((approval) => (
                      <ApprovalCheckpointCard
                        key={approval.id}
                        approval={approval}
                        canApprove={canApprove}
                        organizationId={organizationId}
                        accessToken={accessToken}
                        onStatusChange={onApprovalStatusChange}
                      />
                    ))}
                  </div>
                ) : null}

                {message.explicit_evidence &&
                message.explicit_evidence.length > 0 ? (
                  <div className="rounded-lg border border-hp-teal/25 bg-hp-teal/[0.05] p-3">
                    <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-hp-teal-text">
                      <CheckCircle2 className="size-3.5" aria-hidden="true" />
                      Explicit evidence
                    </p>
                    <ul className="space-y-1 text-xs leading-relaxed text-foreground">
                      {message.explicit_evidence.map((item, i) => (
                        <li key={i} className="flex gap-2">
                          <span className="mt-1.5 size-1 shrink-0 rounded-full bg-hp-teal" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {message.interpretation && message.interpretation.length > 0 ? (
                  <div className="rounded-lg border border-border bg-background p-3">
                    <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Lightbulb
                        className="size-3.5 text-hp-accent-text"
                        aria-hidden="true"
                      />
                      Interpretation
                    </p>
                    <ul className="space-y-1 text-xs leading-relaxed text-muted-foreground">
                      {message.interpretation.map((item, i) => (
                        <li key={i} className="flex gap-2">
                          <span className="mt-1.5 size-1 shrink-0 rounded-full bg-hp-accent" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {sources.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-2.5">
                    {sources.map((src, idx) => {
                      const num = src.citation_number ?? idx + 1;
                      const isSelected =
                        isActive && selectedCitationNumber === num;
                      return (
                        <button
                          key={`${src.chunk_id ?? idx}-${num}`}
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            onClickCitation(message.id, num, sources);
                          }}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
                            isSelected
                              ? "border-hp-accent bg-hp-accent text-white"
                              : "border-border bg-background text-foreground hover:border-hp-accent/40"
                          )}
                        >
                          <span className="font-mono tabular-nums">
                            [{num}]
                          </span>
                          <span className="max-w-[120px] truncate">
                            {src.candidate_name?.trim() || "Resume"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </motion.article>
          );
        })}

        {isStreaming ? (
          <div className="flex gap-2.5">
            <div
              aria-hidden="true"
              className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-hp-accent-soft text-hp-accent-text"
            >
              <Bot className="size-4" />
            </div>
            <div className="min-w-0 flex-1 space-y-3 rounded-xl border border-hp-accent/30 bg-card p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-hp-accent-text">
                <span className="size-2 animate-pulse rounded-full bg-hp-accent" />
                <span>
                  {streamingStatus ||
                    (streamingSources.length > 0
                      ? `Synthesizing grounded response from ${streamingSources.length} sources...`
                      : "Running recruiting agent workflow...")}
                </span>
                {streamingIntent && streamingIntent !== "general" ? (
                  <Badge variant="accent" className="h-5 px-1.5 text-xs">
                    {formatAgentIntentLabel(streamingIntent)}
                  </Badge>
                ) : null}
              </div>

              {streamingToolActivity.length > 0 ? (
                <ToolActivityTimeline
                  items={streamingToolActivity}
                  defaultExpanded
                />
              ) : null}

              {streamingText ? (
                <CitedText
                  text={streamingText}
                  sources={streamingSources}
                  messageId="streaming"
                  selectedCitationNumber={selectedCitationNumber}
                  isActiveMessage={activeMessageId === "streaming"}
                  onClickCitation={onClickCitation}
                />
              ) : null}

              {streamingCandidates.length > 0 ? (
                <CandidateResultCards candidates={streamingCandidates} />
              ) : null}

              {streamingApprovals.length > 0 ? (
                <div className="space-y-2.5">
                  {streamingApprovals.map((approval) => (
                    <ApprovalCheckpointCard
                      key={approval.id}
                      approval={approval}
                      canApprove={canApprove}
                      organizationId={organizationId}
                      accessToken={accessToken}
                      onStatusChange={onApprovalStatusChange}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        <div ref={bottomRef} />
      </div>
    </ScrollArea>
  );
}
