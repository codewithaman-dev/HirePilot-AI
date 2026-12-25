"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Briefcase,
  ExternalLink,
  FileText,
  Hash,
  Loader2,
  Search,
  User,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PickerOption } from "@/components/assistant/chat-composer";
import {
  formatSimilarityPercent,
  parseSkillFilterInput,
  searchResumesSemantically,
} from "@/lib/assistant-api";
import { ApiError } from "@/lib/api";
import type { CitationSource, RagSearchResponse } from "@/lib/phase5-types";

export interface SemanticSearchPanelProps {
  organizationId?: string;
  accessToken?: string;
  candidates: readonly PickerOption[];
  jobs: readonly PickerOption[];
  onInspectResult?: (source: CitationSource, index: number) => void;
}

const ALL_VALUE = "__all__";

export function SemanticSearchPanel({
  organizationId,
  accessToken,
  candidates,
  jobs,
  onInspectResult,
}: SemanticSearchPanelProps) {
  const [query, setQuery] = useState("");
  const [topK, setTopK] = useState(8);
  const [minSimilarity, setMinSimilarity] = useState(0.25);
  const [candidateId, setCandidateId] = useState("");
  const [jobId, setJobId] = useState("");
  const [skillsInput, setSkillsInput] = useState("");

  const [isSearching, setIsSearching] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [response, setResponse] = useState<RagSearchResponse | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    setIsSearching(true);
    setErrorMessage(null);

    try {
      const skills = parseSkillFilterInput(skillsInput);
      const data = await searchResumesSemantically(
        {
          query: trimmed,
          top_k: topK,
          min_similarity: minSimilarity,
          candidate_id: candidateId || null,
          job_id: jobId || null,
          skills: skills.length > 0 ? skills : undefined,
        },
        { organizationId, accessToken }
      );
      setResponse(data);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Semantic search failed. Please try again.");
      }
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="space-y-3 border-b border-border bg-card px-4 py-4 sm:px-6"
      >
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search indexed resume chunks (e.g. FastAPI async PostgreSQL migrations)..."
              aria-label="Semantic search query"
              className="pl-9"
            />
          </div>
          <Button
            type="submit"
            disabled={!query.trim() || isSearching}
            className="bg-hp-accent text-white hover:bg-hp-accent-hover shrink-0"
          >
            {isSearching ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="size-4" aria-hidden="true" />
            )}
            Search
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <Select
            value={candidateId || ALL_VALUE}
            onValueChange={(next) =>
              setCandidateId(next === ALL_VALUE ? "" : next)
            }
          >
            <SelectTrigger size="sm" aria-label="Filter results by candidate" className="text-xs">
              <User className="size-3.5 text-muted-foreground" aria-hidden="true" />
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
            value={jobId || ALL_VALUE}
            onValueChange={(next) => setJobId(next === ALL_VALUE ? "" : next)}
          >
            <SelectTrigger size="sm" aria-label="Filter results by job" className="text-xs">
              <Briefcase className="size-3.5 text-muted-foreground" aria-hidden="true" />
              <SelectValue placeholder="Any job context" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>Any job context</SelectItem>
              {jobs.map((job) => (
                <SelectItem key={job.id} value={job.id}>
                  {job.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Input
            value={skillsInput}
            onChange={(event) => setSkillsInput(event.target.value)}
            placeholder="Skills (comma-separated)"
            aria-label="Filter by skills"
            className="h-8 text-xs"
          />

          <label className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground">
            <span>Top K</span>
            <input
              type="range"
              min={1}
              max={20}
              step={1}
              value={topK}
              onChange={(event) => setTopK(Number(event.target.value))}
              aria-label="Maximum results"
              className="w-16 accent-hp-accent"
            />
            <span className="w-4 text-right font-mono font-semibold text-foreground tabular-nums">
              {topK}
            </span>
          </label>

          <label className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground">
            <span>Min sim</span>
            <input
              type="range"
              min={0}
              max={0.9}
              step={0.05}
              value={minSimilarity}
              onChange={(event) => setMinSimilarity(Number(event.target.value))}
              aria-label="Minimum similarity threshold"
              className="w-16 accent-hp-teal"
            />
            <span className="w-8 text-right font-mono font-semibold text-foreground tabular-nums">
              {Math.round(minSimilarity * 100)}%
            </span>
          </label>
        </div>
      </form>

      <ScrollArea className="flex-1 min-h-0">
        <div className="mx-auto max-w-4xl space-y-4 px-4 py-5 sm:px-6">
          {errorMessage ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {errorMessage}
            </div>
          ) : null}

          {!response && !isSearching && !errorMessage ? (
            <Card className="border-dashed border-border bg-card">
              <CardContent className="py-10 text-center">
                <Search
                  className="mx-auto mb-2 size-5 text-muted-foreground"
                  aria-hidden="true"
                />
                <h2 className="text-sm font-semibold text-foreground">
                  Direct vector search across indexed resumes
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Enter a technical query, filter by candidate or skills, and inspect ranked chunk similarity scores.
                </p>
              </CardContent>
            </Card>
          ) : null}

          {response ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {response.total}
                  </span>{" "}
                  matching {response.total === 1 ? "chunk" : "chunks"}
                  {typeof response.latency_ms === "number" ? (
                    <>
                      {" "}
                      ·{" "}
                      <span className="tabular-nums">
                        {Math.round(response.latency_ms)} ms
                      </span>
                    </>
                  ) : null}
                </span>
                <Badge variant="outline" className="font-mono text-xs">
                  {response.embedding_model} ({response.embedding_dimensions}d)
                </Badge>
              </div>

              {response.results.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="py-8 text-center text-sm text-muted-foreground">
                    No resume chunks met the{" "}
                    <span className="font-medium tabular-nums text-foreground">
                      {Math.round(minSimilarity * 100)}%
                    </span>{" "}
                    similarity threshold. Try lowering min similarity or broadening your query.
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {response.results.map((item, idx) => {
                    const similarityLabel = formatSimilarityPercent(item.similarity);
                    const pct =
                      typeof item.similarity === "number" &&
                      Number.isFinite(item.similarity)
                        ? Math.max(0, Math.min(100, Math.round(item.similarity * 100)))
                        : 0;
                    return (
                      <Card
                        key={`${item.chunk_id ?? item.resume_id ?? idx}-${idx}`}
                        onClick={() => onInspectResult?.(item, idx + 1)}
                        className="cursor-pointer border-border bg-card transition-colors hover:border-hp-accent/40"
                      >
                        <CardContent className="space-y-3 p-4">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="truncate text-sm font-semibold text-foreground">
                                {item.candidate_name?.trim() || "Unknown candidate"}
                              </h3>
                              {item.candidate_title ? (
                                <p className="truncate text-xs text-muted-foreground">
                                  {item.candidate_title}
                                </p>
                              ) : null}
                            </div>

                            <div className="flex items-center gap-2">
                              <Badge variant="teal" className="tabular-nums text-xs">
                                {similarityLabel} match
                              </Badge>
                              {item.candidate_id ? (
                                <Link
                                  href={`/candidates/${encodeURIComponent(item.candidate_id)}`}
                                  onClick={(event) => event.stopPropagation()}
                                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium text-foreground hover:border-hp-accent/40 hover:text-hp-accent-text"
                                >
                                  Profile
                                  <ExternalLink className="size-3" aria-hidden="true" />
                                </Link>
                              ) : null}
                            </div>
                          </div>

                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-hp-teal transition-[width] duration-200"
                              style={{ width: `${pct}%` }}
                            />
                          </div>

                          <p className="whitespace-pre-wrap break-words rounded-md bg-background p-3 text-xs leading-relaxed text-foreground">
                            {item.chunk_text}
                          </p>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                            {item.resume_file_name ? (
                              <span className="flex items-center gap-1">
                                <FileText className="size-3" aria-hidden="true" />
                                {item.resume_file_name}
                              </span>
                            ) : null}
                            {typeof item.chunk_index === "number" ? (
                              <span className="flex items-center gap-0.5 tabular-nums">
                                <Hash className="size-3" aria-hidden="true" />
                                chunk {item.chunk_index}
                              </span>
                            ) : null}
                            <Badge variant="outline" className="font-mono text-xs">
                              {item.embedding_model ?? response.embedding_model}
                            </Badge>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </>
          ) : null}
        </div>
      </ScrollArea>
    </div>
  );
}
