"use client";

import { RotateCcw, Search, Sparkles } from "lucide-react";

import { formatStageLabel } from "@/components/candidates/candidate-badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CANDIDATE_PIPELINE_STAGES,
  RESUME_PARSE_STATUSES,
} from "@/lib/phase3-types";

export interface CandidateDirectoryFiltersProps {
  search: string;
  pipelineStage: string;
  parseStatus: string;
  skill: string;
  onSearchChange: (value: string) => void;
  onPipelineStageChange: (value: string) => void;
  onParseStatusChange: (value: string) => void;
  onSkillChange: (value: string) => void;
  onReset: () => void;
  hasActiveFilters: boolean;
}

export function CandidateDirectoryFilters({
  search,
  pipelineStage,
  parseStatus,
  skill,
  onSearchChange,
  onPipelineStageChange,
  onParseStatusChange,
  onSkillChange,
  onReset,
  hasActiveFilters,
}: CandidateDirectoryFiltersProps) {
  return (
    <div className="rounded-xl border border-border bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="grid gap-3 md:grid-cols-12">
        <div className="relative md:col-span-4">
          <Search
            className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search name, title, email, summary..."
            aria-label="Search candidates"
            className="pl-9"
          />
        </div>

        <div className="relative md:col-span-3">
          <Sparkles
            className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="text"
            value={skill}
            onChange={(event) => onSkillChange(event.target.value)}
            placeholder="Filter by skill (e.g. TypeScript)"
            aria-label="Filter by skill"
            className="pl-9"
          />
        </div>

        <div className="md:col-span-2">
          <Select value={pipelineStage} onValueChange={onPipelineStageChange}>
            <SelectTrigger aria-label="Filter by pipeline stage">
              <SelectValue placeholder="All stages" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All stages</SelectItem>
              {CANDIDATE_PIPELINE_STAGES.map((stage) => (
                <SelectItem key={stage} value={stage}>
                  {formatStageLabel(stage)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="md:col-span-2">
          <Select value={parseStatus} onValueChange={onParseStatusChange}>
            <SelectTrigger aria-label="Filter by parse status">
              <SelectValue placeholder="All parse statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {RESUME_PARSE_STATUSES.map((status) => (
                <SelectItem key={status} value={status} className="capitalize">
                  {status.charAt(0).toUpperCase() + status.slice(1)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center justify-end md:col-span-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onReset}
            disabled={!hasActiveFilters}
            className="w-full md:w-auto"
            title="Reset all filters"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            <span className="md:sr-only">Reset</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
