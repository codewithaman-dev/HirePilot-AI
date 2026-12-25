"use client";

import { useState, type KeyboardEvent } from "react";
import { Briefcase, Send, Square, User } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { buildAssistantContextSummary } from "@/lib/assistant-api";

export interface PickerOption {
  id: string;
  label: string;
}

export interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
  disabled?: boolean;
  candidates: readonly PickerOption[];
  jobs: readonly PickerOption[];
  selectedCandidateId: string;
  selectedJobId: string;
  topK: number;
  onCandidateChange: (id: string) => void;
  onJobChange: (id: string) => void;
  onTopKChange: (topK: number) => void;
}

const ALL_VALUE = "__all__";

export function ChatComposer({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  disabled = false,
  candidates,
  jobs,
  selectedCandidateId,
  selectedJobId,
  topK,
  onCandidateChange,
  onJobChange,
  onTopKChange,
}: ChatComposerProps) {
  const [focused, setFocused] = useState(false);

  const selectedCandidate = candidates.find((c) => c.id === selectedCandidateId);
  const selectedJob = jobs.find((j) => j.id === selectedJobId);
  const contextSummary = buildAssistantContextSummary({
    candidateName: selectedCandidate?.label,
    jobTitle: selectedJob?.label,
    topK,
  });

  const canSubmit = value.trim().length > 0 && !disabled && !isStreaming;

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (canSubmit) {
        onSend();
      }
    }
  };

  return (
    <div className="border-t border-border bg-card px-4 py-3 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={selectedCandidateId || ALL_VALUE}
            onValueChange={(next) =>
              onCandidateChange(next === ALL_VALUE ? "" : next)
            }
          >
            <SelectTrigger
              size="sm"
              aria-label="Filter by candidate"
              className="h-9 md:h-7 w-auto max-w-[190px] text-xs"
            >
              <User className="size-3 text-muted-foreground" aria-hidden="true" />
              <SelectValue placeholder="All candidates" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>All candidates</SelectItem>
              {candidates.map((cand) => (
                <SelectItem key={cand.id} value={cand.id}>
                  {cand.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={selectedJobId || ALL_VALUE}
            onValueChange={(next) =>
              onJobChange(next === ALL_VALUE ? "" : next)
            }
          >
            <SelectTrigger
              size="sm"
              aria-label="Filter by job context"
              className="h-9 md:h-7 w-auto max-w-[200px] text-xs"
            >
              <Briefcase className="size-3 text-muted-foreground" aria-hidden="true" />
              <SelectValue placeholder="Any job" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>Any job</SelectItem>
              {jobs.map((job) => (
                <SelectItem key={job.id} value={job.id}>
                  {job.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
            <span>Top K</span>
            <input
              type="range"
              min={1}
              max={20}
              step={1}
              value={topK}
              onChange={(event) => onTopKChange(Number(event.target.value))}
              aria-label="Top K retrieved chunks"
              className="h-1.5 w-20 cursor-pointer accent-hp-accent"
            />
            <span className="w-4 text-right font-mono font-semibold text-foreground tabular-nums">
              {topK}
            </span>
          </label>
        </div>

        <div
          className={`flex items-end gap-2 rounded-xl border bg-card p-2 transition-shadow ${
            focused
              ? "border-hp-accent ring-3 ring-ring/15"
              : "border-border"
          }`}
        >
          <textarea
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder="Ask about candidate skills, projects, or compare profiles... (Enter to send, Shift+Enter for newline)"
            rows={2}
            disabled={disabled}
            aria-label="Message assistant"
            className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent px-2 py-1 text-sm text-foreground placeholder:text-muted-foreground outline-none disabled:opacity-50"
          />

          {isStreaming ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onStop}
              aria-label="Stop streaming response"
              className="h-9 shrink-0 border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
            >
              <Square className="size-3.5 fill-current" aria-hidden="true" />
              Stop
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={onSend}
              disabled={!canSubmit}
              aria-label="Send message"
              className="h-9 shrink-0 bg-hp-accent text-white hover:bg-hp-accent-hover disabled:bg-border disabled:text-muted-foreground"
            >
              <Send className="size-3.5" aria-hidden="true" />
              Send
            </Button>
          )}
        </div>

        <p className="text-xs text-muted-foreground">
          Scope: <span className="font-medium text-foreground">{contextSummary}</span>
        </p>
      </div>
    </div>
  );
}
