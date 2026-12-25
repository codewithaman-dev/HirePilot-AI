"use client";

import { RotateCcw, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  JOB_EMPLOYMENT_TYPES,
  type JobSortField,
  type JobSortOrder,
} from "@/lib/phase4-types";

export const JOB_STATUS_TABS = [
  { value: "all", label: "All" },
  { value: "open", label: "Active" },
  { value: "draft", label: "Draft" },
  { value: "paused", label: "Paused" },
  { value: "closed", label: "Closed" },
  { value: "archived", label: "Archived" },
] as const;

export type SortOptionValue =
  | "created_at:desc"
  | "updated_at:desc"
  | "title:asc"
  | "minimum_experience:desc"
  | "minimum_experience:asc";

const SORT_OPTIONS: { value: SortOptionValue; label: string }[] = [
  { value: "created_at:desc", label: "Newest first" },
  { value: "updated_at:desc", label: "Recently updated" },
  { value: "title:asc", label: "Title (A–Z)" },
  { value: "minimum_experience:desc", label: "Experience (high–low)" },
  { value: "minimum_experience:asc", label: "Experience (low–high)" },
];

export function parseSortOption(value: SortOptionValue): {
  sortBy: JobSortField;
  sortOrder: JobSortOrder;
} {
  const [sortBy, sortOrder] = value.split(":") as [JobSortField, JobSortOrder];
  return { sortBy, sortOrder };
}

export interface JobFiltersProps {
  search: string;
  status: string;
  employmentType: string;
  department: string;
  sortValue: SortOptionValue;
  onSearchChange: (value: string) => void;
  onStatusChange: (value: string) => void;
  onEmploymentTypeChange: (value: string) => void;
  onDepartmentChange: (value: string) => void;
  onSortChange: (value: SortOptionValue) => void;
  onReset: () => void;
  hasActiveFilters: boolean;
}

export function JobFilters({
  search,
  status,
  employmentType,
  department,
  sortValue,
  onSearchChange,
  onStatusChange,
  onEmploymentTypeChange,
  onDepartmentChange,
  onSortChange,
  onReset,
  hasActiveFilters,
}: JobFiltersProps) {
  return (
    <div className="space-y-3 rounded-xl border border-border bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={status} onValueChange={onStatusChange} className="w-full sm:w-auto">
          <TabsList className="flex w-full flex-wrap justify-start sm:w-auto">
            {JOB_STATUS_TABS.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value}>
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onReset}
          disabled={!hasActiveFilters}
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          Reset filters
        </Button>
      </div>

      <div className="grid gap-3 md:grid-cols-12">
        <div className="relative md:col-span-5">
          <Search
            className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search job title, skills, or description..."
            aria-label="Search jobs"
            className="pl-9"
          />
        </div>

        <div className="md:col-span-3">
          <Input
            type="text"
            value={department}
            onChange={(event) => onDepartmentChange(event.target.value)}
            placeholder="Filter by department"
            aria-label="Filter by department"
          />
        </div>

        <div className="md:col-span-2">
          <Select value={employmentType} onValueChange={onEmploymentTypeChange}>
            <SelectTrigger aria-label="Filter by employment type">
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {JOB_EMPLOYMENT_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {type}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="md:col-span-2">
          <Select
            value={sortValue}
            onValueChange={(value) => onSortChange(value as SortOptionValue)}
          >
            <SelectTrigger aria-label="Sort jobs">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
