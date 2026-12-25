"use client";

import { useState } from "react";
import {
  Check,
  MessageSquarePlus,
  MessageSquareText,
  Pencil,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import type { ConversationSummary } from "@/lib/phase5-types";
import { cn } from "@/lib/utils";

export interface ConversationSidebarProps {
  conversations: readonly ConversationSummary[];
  activeConversationId: string | null;
  isLoading: boolean;
  isError: boolean;
  isCreating: boolean;
  onSelectConversation: (conversationId: string) => void;
  onCreateConversation: () => void;
  onRenameConversation: (conversationId: string, title: string) => Promise<void>;
  onDeleteConversation: (conversationId: string) => Promise<void>;
  onRetry: () => void;
  className?: string;
}

export function ConversationSidebar({
  conversations,
  activeConversationId,
  isLoading,
  isError,
  isCreating,
  onSelectConversation,
  onCreateConversation,
  onRenameConversation,
  onDeleteConversation,
  onRetry,
  className,
}: ConversationSidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ConversationSummary | null>(
    null
  );
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const startRename = (conversation: ConversationSummary) => {
    setEditingId(conversation.id);
    setDraftTitle(conversation.title);
  };

  const cancelRename = () => {
    setEditingId(null);
    setDraftTitle("");
  };

  const submitRename = async (conversationId: string) => {
    const trimmed = draftTitle.trim();
    if (!trimmed) return;
    setSavingId(conversationId);
    try {
      await onRenameConversation(conversationId, trimmed);
      setEditingId(null);
      setDraftTitle("");
    } finally {
      setSavingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeletingId(deleteTarget.id);
    try {
      await onDeleteConversation(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <aside
      aria-label="Conversation history"
      className={cn("flex h-full min-h-0 flex-col bg-white", className)}
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] p-3">
        <span className="text-xs font-medium text-[#667085]">
          Conversations
        </span>
        <Button
          type="button"
          size="sm"
          onClick={onCreateConversation}
          disabled={isCreating}
          className="h-8 bg-[#101828] px-2.5 text-xs text-white hover:bg-[#1D2939]"
        >
          <MessageSquarePlus className="size-3.5" aria-hidden="true" />
          New chat
        </Button>
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <div className="space-y-1 p-2">
          {isLoading ? (
            <div className="space-y-2 p-1">
              <Skeleton className="h-10 w-full rounded-md" />
              <Skeleton className="h-10 w-full rounded-md" />
              <Skeleton className="h-10 w-full rounded-md" />
            </div>
          ) : isError ? (
            <div className="space-y-2 rounded-lg border border-red-200 bg-red-50/60 p-3 text-xs text-[#101828]">
              <p>Could not load conversations.</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRetry}
                className="h-7 text-xs"
              >
                <RefreshCw className="size-3" aria-hidden="true" />
                Retry
              </Button>
            </div>
          ) : conversations.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-4 text-center text-xs text-[#667085]">
              <MessageSquareText
                className="mx-auto mb-1.5 size-4 text-[#98A2B3]"
                aria-hidden="true"
              />
              No conversations yet. Start a new chat to query indexed resumes.
            </div>
          ) : (
            conversations.map((conv) => {
              const isActive = conv.id === activeConversationId;
              const isEditing = editingId === conv.id;

              if (isEditing) {
                return (
                  <form
                    key={conv.id}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void submitRename(conv.id);
                    }}
                    className="flex items-center gap-1 rounded-md border border-[#635BFF]/40 bg-[#F8FAFC] p-1.5"
                  >
                    <Input
                      value={draftTitle}
                      onChange={(event) => setDraftTitle(event.target.value)}
                      aria-label="Conversation title"
                      autoFocus
                      maxLength={200}
                      className="h-7 text-xs"
                    />
                    <Button
                      type="submit"
                      size="icon"
                      variant="ghost"
                      disabled={!draftTitle.trim() || savingId === conv.id}
                      aria-label="Save title"
                      className="size-7 shrink-0 text-[#14B8A6]"
                    >
                      <Check className="size-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={cancelRename}
                      aria-label="Cancel rename"
                      className="size-7 shrink-0 text-[#667085]"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </Button>
                  </form>
                );
              }

              return (
                <div
                  key={conv.id}
                  className={cn(
                    "group flex items-center gap-1 rounded-md px-2 py-2 transition-colors",
                    isActive
                      ? "bg-[#635BFF]/10 text-[#101828]"
                      : "text-[#1D2939] hover:bg-[#F8FAFC]"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/30 rounded"
                  >
                    <MessageSquareText
                      className={cn(
                        "size-3.5 shrink-0",
                        isActive ? "text-[#635BFF]" : "text-[#667085]"
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate text-xs font-medium">
                      {conv.title}
                    </span>
                  </button>

                  <div className="flex shrink-0 items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => startRename(conv)}
                      aria-label={`Rename ${conv.title}`}
                      className="size-6 text-[#667085] hover:text-[#101828]"
                    >
                      <Pencil className="size-3" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeleteTarget(conv)}
                      aria-label={`Delete ${conv.title}`}
                      className="size-6 text-[#667085] hover:text-red-600"
                    >
                      <Trash2 className="size-3" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </ScrollArea>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete conversation?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes{" "}
              <span className="font-medium text-[#101828]">
                {deleteTarget?.title ?? "this conversation"}
              </span>{" "}
              and its messages. Candidate resumes and index chunks are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(deletingId)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void confirmDelete();
              }}
              disabled={Boolean(deletingId)}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              {deletingId ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </aside>
  );
}
