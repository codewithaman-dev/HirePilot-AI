"use client";

import Link from "next/link";
import { BookOpen, ExternalLink, FileText, Hash } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatSimilarityPercent } from "@/lib/assistant-api";
import type { CitationSource } from "@/lib/phase5-types";
import { cn } from "@/lib/utils";

export interface SourceCitationPanelProps {
  sources: readonly CitationSource[];
  selectedCitationNumber: number | null;
  onSelectCitation: (citationNumber: number) => void;
  title?: string;
  emptyText?: string;
  className?: string;
}

export function SourceCitationPanel({
  sources,
  selectedCitationNumber,
  onSelectCitation,
  title = "Cited evidence",
  emptyText = "Select an assistant message or click a [1] citation pill to inspect the underlying resume excerpt.",
  className,
}: SourceCitationPanelProps) {
  return (
    <aside
      aria-label="Source citations"
      className={cn(
        "flex h-full min-h-0 flex-col bg-white",
        className
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="size-4 shrink-0 text-[#635BFF]" aria-hidden="true" />
          <h2 className="truncate text-sm font-semibold text-[#101828]">
            {title}
          </h2>
        </div>
        <Badge variant="secondary" className="tabular-nums text-[11px]">
          {sources.length}
        </Badge>
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <div className="space-y-3 p-4">
          {sources.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs leading-relaxed text-[#667085]">
              {emptyText}
            </div>
          ) : (
            sources.map((source, idx) => {
              const citationNumber = source.citation_number ?? idx + 1;
              const isSelected = selectedCitationNumber === citationNumber;
              const similarityLabel = formatSimilarityPercent(source.similarity);
              const similarityPct =
                typeof source.similarity === "number" && Number.isFinite(source.similarity)
                  ? Math.max(0, Math.min(100, Math.round(source.similarity * 100)))
                  : 0;
              const displayName =
                source.candidate_name?.trim() || "Unknown candidate";
              const key = `${source.chunk_id ?? source.resume_id ?? "src"}-${citationNumber}`;

              return (
                <article
                  key={key}
                  id={`citation-card-${citationNumber}`}
                  onClick={() => onSelectCitation(citationNumber)}
                  className={cn(
                    "cursor-pointer rounded-lg border p-3.5 transition-colors",
                    isSelected
                      ? "border-[#635BFF] bg-[#635BFF]/[0.03] ring-1 ring-[#635BFF]/20"
                      : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1]"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={cn(
                          "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded px-1.5 font-mono text-[11px] font-semibold tabular-nums",
                          isSelected
                            ? "bg-[#635BFF] text-white"
                            : "bg-[#F1F5F9] text-[#1D2939]"
                        )}
                      >
                        [{citationNumber}]
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#101828]">
                          {displayName}
                        </p>
                        {source.candidate_title ? (
                          <p className="truncate text-[11px] text-[#667085]">
                            {source.candidate_title}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <Badge
                      variant="teal"
                      className="shrink-0 tabular-nums text-[11px]"
                    >
                      {similarityLabel}
                    </Badge>
                  </div>

                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                    <div
                      className="h-full rounded-full bg-[#14B8A6] transition-[width] duration-200"
                      style={{ width: `${similarityPct}%` }}
                    />
                  </div>

                  <p className="mt-2.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-[#1D2939]">
                    {source.chunk_text}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[#F1F5F9] pt-2.5 text-[11px] text-[#667085]">
                    {source.resume_file_name ? (
                      <span className="flex items-center gap-1 min-w-0 max-w-[180px]">
                        <FileText className="size-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{source.resume_file_name}</span>
                      </span>
                    ) : null}
                    {typeof source.chunk_index === "number" ? (
                      <span className="flex items-center gap-0.5 tabular-nums">
                        <Hash className="size-3" aria-hidden="true" />
                        chunk {source.chunk_index}
                      </span>
                    ) : null}
                    {source.embedding_model ? (
                      <span className="font-mono text-[10px]">
                        {source.embedding_model}
                      </span>
                    ) : null}
                  </div>

                  {source.candidate_id ? (
                    <div className="mt-2.5">
                      <Link
                        href={`/candidates/${encodeURIComponent(source.candidate_id)}`}
                        onClick={(event) => event.stopPropagation()}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#635BFF] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/30 rounded"
                      >
                        View candidate profile
                        <ExternalLink className="size-3" aria-hidden="true" />
                      </Link>
                    </div>
                  ) : null}
                </article>
              );
            })
          )}
        </div>
      </ScrollArea>
    </aside>
  );
}
