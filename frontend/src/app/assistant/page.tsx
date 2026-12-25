"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  BookOpen,
  Bot,
  MessageSquareText,
  PanelLeft,
  RotateCw,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { ChatComposer } from "@/components/assistant/chat-composer";
import { ChatMessageList } from "@/components/assistant/chat-message-list";
import { ConversationSidebar } from "@/components/assistant/conversation-sidebar";
import { RagIndexStatusBar } from "@/components/assistant/rag-index-status-bar";
import { SemanticSearchPanel } from "@/components/assistant/semantic-search-panel";
import { SourceCitationPanel } from "@/components/assistant/source-citation-panel";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  hasWorkspacePermission,
  useWorkspace,
} from "@/hooks/use-workspace";
import {
  AGENT_STARTER_PROMPTS,
  agentQueryKeys,
  listAgentTools,
  mapAgentErrorToMessage,
  streamAgentMessage,
  upsertApprovalCheckpoint,
  upsertToolActivity,
} from "@/lib/agent-api";
import type {
  AgentIntent,
  AgentMessageExtras,
  ApprovalCheckpointItem,
  CandidateCardItem,
  ToolActivityItem,
} from "@/lib/agent-types";
import { ApiError } from "@/lib/api";
import {
  assistantQueryKeys,
  createConversation,
  deleteConversation,
  getConversation,
  getRagStatus,
  indexAllResumes,
  listConversations,
  renameConversation,
} from "@/lib/assistant-api";
import { candidatesQueryKeys, listCandidates } from "@/lib/candidates-api";
import { jobsQueryKeys, listJobs } from "@/lib/jobs-api";
import type {
  AssistantMessage,
  CitationSource,
} from "@/lib/phase5-types";
import type { ApprovalStatus } from "@/lib/phase6-types";

interface AgentBannerError {
  title: string;
  detail: string;
  kind: "permission" | "timeout" | "provider" | "validation" | "generic";
  retryContent?: string;
}

export default function AssistantPage() {
  const workspace = useWorkspace();
  const queryClient = useQueryClient();

  const accessToken = workspace.session?.access_token;
  const organizationId = workspace.profile?.organization_id;
  const isReady =
    workspace.configured && Boolean(accessToken) && Boolean(organizationId);

  const canIndexResumes =
    hasWorkspacePermission(workspace.profile, "resumes", "write") ||
    hasWorkspacePermission(workspace.profile, "resumes", "create") ||
    hasWorkspacePermission(workspace.profile, "candidates", "write") ||
    workspace.profile?.role === "owner" ||
    workspace.profile?.role === "admin" ||
    workspace.profile?.role === "recruiter";

  const canApproveActions =
    hasWorkspacePermission(workspace.profile, "approvals", "approve") ||
    hasWorkspacePermission(workspace.profile, "approvals", "write") ||
    workspace.profile?.role === "owner" ||
    workspace.profile?.role === "admin" ||
    workspace.profile?.role === "recruiter";

  const [activeTab, setActiveTab] = useState<"chat" | "search">("chat");
  const [selectedConversationId, setSelectedConversationId] = useState<
    string | null
  >(null);
  const [composerValue, setComposerValue] = useState("");
  const [selectedCandidateId, setSelectedCandidateId] = useState("");
  const [selectedJobId, setSelectedJobId] = useState("");
  const [topK, setTopK] = useState(8);

  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);
  const [panelSources, setPanelSources] = useState<CitationSource[]>([]);
  const [selectedCitationNumber, setSelectedCitationNumber] = useState<
    number | null
  >(null);

  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [mobileCitationsOpen, setMobileCitationsOpen] = useState(false);

  const [isCreating, setIsCreating] = useState(false);
  const [isIndexing, setIsIndexing] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [streamingSources, setStreamingSources] = useState<CitationSource[]>([]);
  const [streamingStatus, setStreamingStatus] = useState<string | null>(null);
  const [streamingIntent, setStreamingIntent] = useState<AgentIntent | null>(
    null
  );
  const [streamingToolActivity, setStreamingToolActivity] = useState<
    ToolActivityItem[]
  >([]);
  const [streamingCandidates, setStreamingCandidates] = useState<
    CandidateCardItem[]
  >([]);
  const [streamingApprovals, setStreamingApprovals] = useState<
    ApprovalCheckpointItem[]
  >([]);
  const [agentExtrasByMessageId, setAgentExtrasByMessageId] = useState<
    Record<string, AgentMessageExtras>
  >({});
  const [errorBanner, setErrorBanner] = useState<AgentBannerError | null>(null);
  const [optimisticMessages, setOptimisticMessages] = useState<
    AssistantMessage[]
  >([]);

  const streamAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  const agentToolsQuery = useQuery({
    queryKey: agentQueryKeys.tools(organizationId),
    queryFn: ({ signal }) =>
      listAgentTools({ organizationId, accessToken, signal }),
    enabled: isReady,
    staleTime: 60_000,
    retry: 1,
  });

  const hasMockTools = useMemo(
    () =>
      (agentToolsQuery.data?.tools ?? []).some(
        (tool) => tool.provider_mode === "mock"
      ),
    [agentToolsQuery.data]
  );

  const ragStatusQuery = useQuery({
    queryKey: assistantQueryKeys.ragStatus(organizationId),
    queryFn: ({ signal }) =>
      getRagStatus({ organizationId, accessToken, signal }),
    enabled: isReady,
    staleTime: 30_000,
  });

  const conversationsQuery = useQuery({
    queryKey: assistantQueryKeys.conversations(organizationId),
    queryFn: ({ signal }) =>
      listConversations({ organizationId, accessToken, signal }),
    enabled: isReady,
    staleTime: 15_000,
  });

  const conversations = useMemo(
    () => conversationsQuery.data?.items ?? [],
    [conversationsQuery.data]
  );

  const effectiveConversationId = useMemo(() => {
    if (
      selectedConversationId &&
      conversations.some((c) => c.id === selectedConversationId)
    ) {
      return selectedConversationId;
    }
    return conversations[0]?.id ?? null;
  }, [conversations, selectedConversationId]);

  const conversationDetailQuery = useQuery({
    queryKey: assistantQueryKeys.conversation(
      organizationId,
      effectiveConversationId ?? "none"
    ),
    queryFn: ({ signal }) =>
      getConversation(effectiveConversationId!, {
        organizationId,
        accessToken,
        signal,
      }),
    enabled: isReady && Boolean(effectiveConversationId),
  });

  const candidatesQuery = useQuery({
    queryKey: candidatesQueryKeys.list(organizationId, {
      page: 1,
      pageSize: 50,
    }),
    queryFn: ({ signal }) =>
      listCandidates({
        organizationId,
        accessToken,
        page: 1,
        pageSize: 50,
        signal,
      }),
    enabled: isReady,
    staleTime: 60_000,
  });

  const jobsQuery = useQuery({
    queryKey: jobsQueryKeys.list(organizationId, { page: 1, pageSize: 50 }),
    queryFn: ({ signal }) =>
      listJobs({
        organizationId,
        accessToken,
        page: 1,
        pageSize: 50,
        signal,
      }),
    enabled: isReady,
    staleTime: 60_000,
  });

  const candidateOptions = useMemo(
    () =>
      (candidatesQuery.data?.items ?? []).map((cand) => ({
        id: cand.id,
        label: cand.full_name,
      })),
    [candidatesQuery.data]
  );

  const jobOptions = useMemo(
    () =>
      (jobsQuery.data?.items ?? []).map((job) => ({
        id: job.id,
        label: job.title,
      })),
    [jobsQuery.data]
  );

  const displayedMessages = useMemo(() => {
    const persisted = conversationDetailQuery.data?.messages ?? [];
    if (optimisticMessages.length === 0) return persisted;
    const seen = new Set(persisted.map((m) => m.id));
    return [
      ...persisted,
      ...optimisticMessages.filter((m) => !seen.has(m.id)),
    ];
  }, [conversationDetailQuery.data?.messages, optimisticMessages]);

  const resetStreamingState = () => {
    setStreamingText("");
    setStreamingSources([]);
    setStreamingStatus(null);
    setStreamingIntent(null);
    setStreamingToolActivity([]);
    setStreamingCandidates([]);
    setStreamingApprovals([]);
  };

  const handleIndexAll = async (force = false) => {
    if (!isReady) return;
    setIsIndexing(true);
    try {
      const result = await indexAllResumes(
        { force },
        { organizationId, accessToken }
      );
      toast.success(
        `Indexed ${result.indexed} resume${result.indexed === 1 ? "" : "s"} (${result.total_chunks} chunks).`
      );
      await queryClient.invalidateQueries({
        queryKey: assistantQueryKeys.ragStatus(organizationId),
      });
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Unable to index resumes right now."
      );
    } finally {
      setIsIndexing(false);
    }
  };

  const handleCreateConversation = async (): Promise<string | null> => {
    if (!isReady) return null;
    setIsCreating(true);
    try {
      const created = await createConversation(
        {
          title: "New chat",
          context_candidate_id: selectedCandidateId || null,
          context_job_id: selectedJobId || null,
        },
        { organizationId, accessToken }
      );
      await queryClient.invalidateQueries({
        queryKey: assistantQueryKeys.conversations(organizationId),
      });
      setSelectedConversationId(created.id);
      setOptimisticMessages([]);
      setErrorBanner(null);
      setPanelSources([]);
      setActiveMessageId(null);
      setSelectedCitationNumber(null);
      setMobileHistoryOpen(false);
      return created.id;
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Unable to create conversation."
      );
      return null;
    } finally {
      setIsCreating(false);
    }
  };

  const handleRenameConversation = async (
    conversationId: string,
    title: string
  ) => {
    try {
      await renameConversation(
        conversationId,
        { title },
        { organizationId, accessToken }
      );
      await queryClient.invalidateQueries({
        queryKey: assistantQueryKeys.conversations(organizationId),
      });
      toast.success("Conversation renamed.");
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Unable to rename conversation."
      );
      throw error;
    }
  };

  const handleDeleteConversation = async (conversationId: string) => {
    try {
      await deleteConversation(conversationId, { organizationId, accessToken });
      if (effectiveConversationId === conversationId) {
        setSelectedConversationId(null);
        setOptimisticMessages([]);
        setErrorBanner(null);
        setPanelSources([]);
        setActiveMessageId(null);
        setSelectedCitationNumber(null);
      }
      await queryClient.invalidateQueries({
        queryKey: assistantQueryKeys.conversations(organizationId),
      });
      toast.success("Conversation deleted.");
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Unable to delete conversation."
      );
      throw error;
    }
  };

  const handleSelectConversation = (conversationId: string) => {
    streamAbortRef.current?.abort();
    setIsStreaming(false);
    resetStreamingState();
    setOptimisticMessages([]);
    setErrorBanner(null);
    setSelectedConversationId(conversationId);
    setPanelSources([]);
    setActiveMessageId(null);
    setSelectedCitationNumber(null);
    setMobileHistoryOpen(false);
  };

  const handleStopStreaming = () => {
    streamAbortRef.current?.abort();
    setIsStreaming(false);
    setStreamingStatus(null);
  };

  const handleApprovalStatusChange = (
    approvalId: string,
    nextStatus: ApprovalStatus
  ) => {
    setStreamingApprovals((prev) =>
      prev.map((item) =>
        item.id === approvalId ? { ...item, status: nextStatus } : item
      )
    );
    setAgentExtrasByMessageId((prev) => {
      const next = { ...prev };
      for (const [msgId, extras] of Object.entries(prev)) {
        if (
          extras.approval_requests?.some((item) => item.id === approvalId)
        ) {
          next[msgId] = {
            ...extras,
            approval_requests: extras.approval_requests.map((item) =>
              item.id === approvalId ? { ...item, status: nextStatus } : item
            ),
          };
        }
      }
      return next;
    });
  };

  const handleSendMessage = async (overrideContent?: string) => {
    const content = (overrideContent ?? composerValue).trim();
    if (!content || !isReady || isStreaming) return;

    const conversationId =
      effectiveConversationId ?? (await handleCreateConversation());
    if (!conversationId) return;

    const tempUserMsg: AssistantMessage = {
      id: `temp-user-${Date.now()}`,
      conversation_id: conversationId,
      role: "user",
      content,
      evidence_status: null,
      explicit_evidence: [],
      interpretation: [],
      sources: [],
      created_at: new Date().toISOString(),
    };

    setComposerValue("");
    setErrorBanner(null);
    setOptimisticMessages((prev) => [...prev, tempUserMsg]);
    resetStreamingState();
    setStreamingStatus("Analyzing request...");
    setIsStreaming(true);

    const controller = new AbortController();
    streamAbortRef.current = controller;

    let streamErrorEncountered = false;
    let collectedIntent: AgentIntent | null = null;
    let collectedTools: ToolActivityItem[] = [];
    let collectedCandidates: CandidateCardItem[] = [];
    let collectedApprovals: ApprovalCheckpointItem[] = [];

    try {
      await streamAgentMessage(
        conversationId,
        {
          content,
          top_k: topK,
          candidate_id: selectedCandidateId || null,
          job_id: selectedJobId || null,
        },
        {
          organizationId,
          accessToken,
          signal: controller.signal,
          onStatus: (payload) => {
            if (payload.message) {
              setStreamingStatus(payload.message);
            }
            if (payload.intent) {
              collectedIntent = payload.intent;
              setStreamingIntent(payload.intent);
            }
          },
          onToolStart: (item) => {
            collectedTools = upsertToolActivity(collectedTools, {
              ...item,
              status: item.status || "running",
            });
            setStreamingToolActivity(collectedTools);
          },
          onToolEnd: (item) => {
            collectedTools = upsertToolActivity(collectedTools, item);
            setStreamingToolActivity(collectedTools);
          },
          onCandidates: (candidates) => {
            collectedCandidates = candidates;
            setStreamingCandidates(candidates);
          },
          onApproval: (approval) => {
            collectedApprovals = upsertApprovalCheckpoint(
              collectedApprovals,
              approval
            );
            setStreamingApprovals(collectedApprovals);
          },
          onSources: (sources) => {
            setStreamingSources(sources);
            setPanelSources(sources);
            setActiveMessageId("streaming");
            if (sources.length > 0) {
              setSelectedCitationNumber(sources[0]?.citation_number ?? 1);
            }
          },
          onDelta: (chunk) => {
            setStreamingText((prev) => prev + chunk);
          },
          onDone: (payload) => {
            if (payload.assistant_message) {
              const finalId = payload.assistant_message.id;
              const finalSources =
                payload.sources ?? payload.assistant_message.sources ?? [];
              setActiveMessageId(finalId);
              setPanelSources(finalSources);
              setAgentExtrasByMessageId((prev) => ({
                ...prev,
                [finalId]: {
                  intent: payload.intent ?? collectedIntent,
                  tool_activity: payload.tool_activity ?? collectedTools,
                  candidate_cards:
                    payload.candidate_cards ?? collectedCandidates,
                  approval_requests:
                    payload.approval_requests ?? collectedApprovals,
                },
              }));
            }
          },
          onError: (err) => {
            streamErrorEncountered = true;
            const mapped = mapAgentErrorToMessage(err);
            setErrorBanner({
              ...mapped,
              retryContent: mapped.kind === "permission" ? undefined : content,
            });
            toast.error(mapped.detail);
          },
        }
      );

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: assistantQueryKeys.conversation(
            organizationId,
            conversationId
          ),
        }),
        queryClient.invalidateQueries({
          queryKey: assistantQueryKeys.conversations(organizationId),
        }),
      ]);
      if (!streamErrorEncountered) {
        setOptimisticMessages([]);
      }
      resetStreamingState();
    } catch (error) {
      if (
        (error instanceof DOMException && error.name === "AbortError") ||
        (error instanceof Error && error.name === "AbortError")
      ) {
        toast.info("Generation stopped.");
      } else {
        const mapped = mapAgentErrorToMessage(
          error instanceof ApiError
            ? { status: error.status, code: error.code, message: error.message }
            : {
                message:
                  error instanceof Error
                    ? error.message
                    : "Unable to send message to AI assistant.",
              }
        );
        setErrorBanner({
          ...mapped,
          retryContent: mapped.kind === "permission" ? undefined : content,
        });
        toast.error(mapped.detail);
      }
      resetStreamingState();
    } finally {
      setIsStreaming(false);
      streamAbortRef.current = null;
    }
  };

  const handleSelectMessageCitations = (
    messageId: string,
    sources: readonly CitationSource[]
  ) => {
    setActiveMessageId(messageId);
    setPanelSources([...sources]);
    if (sources.length > 0) {
      setSelectedCitationNumber(sources[0]?.citation_number ?? 1);
    }
  };

  const handleClickCitation = (
    messageId: string,
    citationNumber: number,
    sources: readonly CitationSource[]
  ) => {
    setActiveMessageId(messageId);
    setPanelSources([...sources]);
    setSelectedCitationNumber(citationNumber);
    if (typeof window !== "undefined" && window.innerWidth < 1280) {
      setMobileCitationsOpen(true);
    }
  };

  const handleInspectSearchResult = (source: CitationSource, index: number) => {
    const num = source.citation_number ?? index;
    setPanelSources([{ ...source, citation_number: num }]);
    setSelectedCitationNumber(num);
    if (typeof window !== "undefined" && window.innerWidth < 1280) {
      setMobileCitationsOpen(true);
    }
  };

  const sidebarNode = (
    <ConversationSidebar
      conversations={conversations}
      activeConversationId={effectiveConversationId}
      isLoading={conversationsQuery.isLoading}
      isError={conversationsQuery.isError}
      isCreating={isCreating}
      onSelectConversation={handleSelectConversation}
      onCreateConversation={() => void handleCreateConversation()}
      onRenameConversation={handleRenameConversation}
      onDeleteConversation={handleDeleteConversation}
      onRetry={() => void conversationsQuery.refetch()}
    />
  );

  const citationNode = (
    <SourceCitationPanel
      sources={panelSources}
      selectedCitationNumber={selectedCitationNumber}
      onSelectCitation={(num) => setSelectedCitationNumber(num)}
    />
  );

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex size-8 items-center justify-center rounded-lg bg-hp-accent-soft text-hp-accent-text">
                <Bot className="size-4" aria-hidden="true" />
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-foreground">
                AI Recruiter Assistant
              </h1>
              {hasMockTools ? (
                <Badge
                  variant="outline"
                  className="border-amber-200 bg-amber-50 text-xs text-amber-800"
                >
                  Mock calendar/email mode
                </Badge>
              ) : null}
            </div>
            <p className="text-sm text-muted-foreground">
              Run grounded candidate search, matching, comparisons, and
              approval-gated interview workflows with live tool visibility.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMobileHistoryOpen(true)}
              aria-label="Open conversation history"
              className="lg:hidden"
            >
              <PanelLeft className="size-4" aria-hidden="true" />
              Chats
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMobileCitationsOpen(true)}
              aria-label="Open source citations"
              className="2xl:hidden"
            >
              <BookOpen className="size-4" aria-hidden="true" />
              Sources ({panelSources.length})
            </Button>
          </div>
        </div>

        <RagIndexStatusBar
          status={ragStatusQuery.data}
          isLoading={ragStatusQuery.isLoading}
          isError={ragStatusQuery.isError}
          canIndex={canIndexResumes}
          isIndexing={isIndexing}
          onIndexAll={(force) => void handleIndexAll(force)}
          onRetry={() => void ragStatusQuery.refetch()}
        />

        <div className="grid h-[calc(100dvh-220px)] min-h-[320px] max-h-[820px] grid-cols-1 overflow-hidden rounded-xl border border-border bg-card sm:h-[calc(100dvh-250px)] sm:min-h-[480px] lg:grid-cols-[260px_minmax(0,1fr)] 2xl:grid-cols-[260px_minmax(0,1fr)_330px]">
          <div className="hidden min-h-0 border-r border-border lg:block">
            {sidebarNode}
          </div>

          <div className="flex min-h-0 min-w-0 flex-col bg-background">
            <Tabs
              value={activeTab}
              onValueChange={(val) =>
                setActiveTab(val === "search" ? "search" : "chat")
              }
              className="flex h-full min-h-0 flex-col gap-0"
            >
              <div className="flex items-center justify-between gap-3 border-b border-border bg-card px-4 py-2.5">
                <TabsList>
                  <TabsTrigger value="chat">
                    <MessageSquareText className="size-3.5" aria-hidden="true" />
                    Assistant chat
                  </TabsTrigger>
                  <TabsTrigger value="search">
                    <Search className="size-3.5" aria-hidden="true" />
                    Semantic search
                  </TabsTrigger>
                </TabsList>

                {effectiveConversationId && activeTab === "chat" ? (
                  <span className="hidden truncate text-xs text-muted-foreground sm:inline">
                    {conversations.find((c) => c.id === effectiveConversationId)
                      ?.title ?? ""}
                  </span>
                ) : null}
              </div>

              <TabsContent
                value="chat"
                className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
              >
                <ChatMessageList
                  messages={displayedMessages}
                  activeMessageId={activeMessageId}
                  selectedCitationNumber={selectedCitationNumber}
                  isStreaming={isStreaming}
                  streamingText={streamingText}
                  streamingSources={streamingSources}
                  streamingStatus={streamingStatus}
                  streamingIntent={streamingIntent}
                  streamingToolActivity={streamingToolActivity}
                  streamingCandidates={streamingCandidates}
                  streamingApprovals={streamingApprovals}
                  agentExtrasByMessageId={agentExtrasByMessageId}
                  canApprove={canApproveActions}
                  organizationId={organizationId}
                  accessToken={accessToken}
                  onApprovalStatusChange={handleApprovalStatusChange}
                  starterPrompts={AGENT_STARTER_PROMPTS}
                  onSelectStarterPrompt={(prompt) => {
                    void handleSendMessage(prompt);
                  }}
                  onSelectMessageCitations={handleSelectMessageCitations}
                  onClickCitation={handleClickCitation}
                />

                {errorBanner ? (
                  <div
                    role="alert"
                    className="mx-4 mb-2 flex flex-wrap items-start justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 sm:mx-6"
                  >
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      <AlertCircle
                        className="mt-0.5 size-4 shrink-0 text-red-600"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="font-semibold">{errorBanner.title}</p>
                        <p className="text-red-700">{errorBanner.detail}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {errorBanner.retryContent ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const retry = errorBanner.retryContent;
                            setErrorBanner(null);
                            if (retry) void handleSendMessage(retry);
                          }}
                          className="h-7 border-red-200 bg-card px-2 text-xs text-red-700 hover:bg-red-100"
                        >
                          <RotateCw className="size-3" aria-hidden="true" />
                          Retry
                        </Button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setErrorBanner(null)}
                        aria-label="Dismiss error"
                        className="rounded p-1 text-red-600 hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ) : null}

                <ChatComposer
                  value={composerValue}
                  onChange={setComposerValue}
                  onSend={() => void handleSendMessage()}
                  onStop={handleStopStreaming}
                  isStreaming={isStreaming}
                  disabled={!isReady}
                  candidates={candidateOptions}
                  jobs={jobOptions}
                  selectedCandidateId={selectedCandidateId}
                  selectedJobId={selectedJobId}
                  topK={topK}
                  onCandidateChange={setSelectedCandidateId}
                  onJobChange={setSelectedJobId}
                  onTopKChange={setTopK}
                />
              </TabsContent>

              <TabsContent
                value="search"
                className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
              >
                <SemanticSearchPanel
                  organizationId={organizationId}
                  accessToken={accessToken}
                  candidates={candidateOptions}
                  jobs={jobOptions}
                  onInspectResult={handleInspectSearchResult}
                />
              </TabsContent>
            </Tabs>
          </div>

          <div className="hidden min-h-0 border-l border-border 2xl:block">
            {citationNode}
          </div>
        </div>
      </div>

      <Sheet open={mobileHistoryOpen} onOpenChange={setMobileHistoryOpen}>
        <SheetContent side="left" className="p-0">
          <SheetHeader className="sr-only">
            <SheetTitle>Conversation history</SheetTitle>
            <SheetDescription>
              Switch between saved assistant conversations.
            </SheetDescription>
          </SheetHeader>
          {sidebarNode}
        </SheetContent>
      </Sheet>

      <Sheet open={mobileCitationsOpen} onOpenChange={setMobileCitationsOpen}>
        <SheetContent side="right" className="p-0 sm:max-w-md">
          <SheetHeader className="sr-only">
            <SheetTitle>Source citations</SheetTitle>
            <SheetDescription>
              Inspect cited resume excerpts and similarity scores.
            </SheetDescription>
          </SheetHeader>
          {citationNode}
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}
