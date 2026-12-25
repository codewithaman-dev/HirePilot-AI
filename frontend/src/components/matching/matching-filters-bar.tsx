"use client";

import { RotateCcw, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { MatchSortBy, MatchSortOrder } from "@/lib/matching-api";

export type MatchSortOptionValue =
  | "overall_score:desc"
  | "overall_score:asc"
  | "matched_at:desc";

export function parseMatchSortOption(value: MatchSortOptionValue): {
  sortBy: MatchSortBy;
  sortOrder: MatchSortOrder;
} {
  const [sortBy, sortOrder] = value.split(":") as [MatchSortBy, MatchSortOrder];
  return { sortBy, sortOrder };
}

export interface MatchingFiltersBarProps {
  searchInput: string;
  onSearchChange: (value: string) => void;
  minScoreInput: string;
  onMinScoreChange: (value: string) => void;
  skillInput: string;
  onSkillChange: (value: string) => void;
  sortValue: MatchSortOptionValue;
  onSortChange: (value: MatchSortOptionValue) => void;
  suggestedSkills: string[];
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  filteredCount: number;
  totalCount: number;
}

export function MatchingFiltersBar({
  searchInput,
  onSearchChange,
  minScoreInput,
  onMinScoreChange,
  skillInput,
  onSkillChange,
  sortValue,
  onSortChange,
  suggestedSkills,
  hasActiveFilters,
  onResetFilters,
  filteredCount,
  totalCount,
}: MatchingFiltersBarProps) {
  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="grid gap-3 md:grid-cols-12">
        <div className="relative md:col-span-5">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={searchInput}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search candidate, title, skill, or rationale..."
            aria-label="Search matched candidates"
            className="pl-9"
          />
        </div>

        <div className="md:col-span-3">
          <Input
            value={skillInput}
            onChange={(event) => onSkillChange(event.target.value)}
            placeholder="Filter by skill (e.g. Python)"
            aria-label="Filter matches by skill"
          />
        </div>

        <div className="md:col-span-2">
          <div className="relative flex items-center">
            <Input
              type="number"
              min={0}
              max={100}
              step={5}
              value={minScoreInput}
              onChange={(event) => onMinScoreChange(event.target.value)}
              placeholder="Min score"
              aria-label="Minimum score filter"
              className="pr-10 tabular-nums"
            />
            <span className="pointer-events-none absolute right-3 text-xs text-muted-foreground">
              /100
            </span>
          </div>
        </div>

        <div className="md:col-span-2">
          <Select
            value={sortValue}
            onValueChange={(value) =>
              onSortChange(value as MatchSortOptionValue)
            }
          >
            <SelectTrigger aria-label="Sort matches">
              <SelectValue placeholder="Sort matches" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="overall_score:desc">Highest score</SelectItem>
              <SelectItem value="overall_score:asc">Lowest score</SelectItem>
              <SelectItem value="matched_at:desc">Most recently matched</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {suggestedSkills.length > 0 ? (
            <>
              <span className="text-xs font-medium text-muted-foreground">
                Job skills:
              </span>
              {suggestedSkills.slice(0, 8).map((skill) => {
                const isActive =
                  skillInput.trim().toLowerCase() === skill.toLowerCase();
                return (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => onSkillChange(isActive ? "" : skill)}
                    className="cursor-pointer rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <Badge
                      variant={isActive ? "accent" : "outline"}
                      className="text-xs"
                    >
                      {skill}
                    </Badge>
                  </button>
                );
              })}
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground tabular-nums">
            Showing <strong className="text-foreground">{filteredCount}</strong>{" "}
            of <strong className="text-foreground">{totalCount}</strong> matches
          </span>
          {hasActiveFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onResetFilters}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              Reset
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
