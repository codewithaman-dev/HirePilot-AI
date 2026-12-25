"use client";

import Link from "next/link";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  FileText,
  MapPin,
  Trash2,
} from "lucide-react";
import { motion } from "motion/react";

import {
  ParseStatusBadge,
  PipelineStageBadge,
  PromptInjectionBadge,
  getCandidateInitials,
} from "@/components/candidates/candidate-badges";
import { MobileCardList } from "@/components/shared/mobile-card-list";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getPaginationWindow } from "@/lib/candidates-api";
import type { CandidateListItem } from "@/lib/phase3-types";

export interface CandidateDirectoryTableProps {
  items: CandidateListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  canDelete: boolean;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextPageSize: number) => void;
  onRequestDelete: (candidate: CandidateListItem) => void;
  onSelectSkill?: (skill: string) => void;
}

export function CandidateDirectoryTable({
  items,
  total,
  page,
  pageSize,
  totalPages,
  canDelete,
  onPageChange,
  onPageSizeChange,
  onRequestDelete,
  onSelectSkill,
}: CandidateDirectoryTableProps) {
  const pagination = getPaginationWindow(page, totalPages, total, pageSize);

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: "easeOut" }}
      className="space-y-4"
    >
      {/* Mobile card list */}
      <div className="md:hidden">
        <MobileCardList
          items={items}
          keyExtractor={(candidate) => candidate.id}
          emptyMessage="No candidates to display."
          renderItem={(candidate) => {
            const topSkills = candidate.skills.slice(0, 3);
            const extraSkills = Math.max(0, candidate.skills.length - 3);
            const confidencePct =
              typeof candidate.confidence_score === "number"
                ? Math.round(candidate.confidence_score * 100)
                : null;
            return (
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <Avatar className="mt-0.5 size-9 shrink-0 border border-border">
                    <AvatarFallback className="bg-hp-accent-soft text-xs font-semibold text-hp-accent-text">
                      {getCandidateInitials(candidate.full_name)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/candidates/${candidate.id}`}
                        className="font-semibold text-foreground transition-colors hover:text-hp-accent-text"
                      >
                        {candidate.full_name}
                      </Link>
                      {candidate.prompt_injection_flagged ? (
                        <PromptInjectionBadge flagged compact />
                      ) : null}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {candidate.current_title || "Title not extracted"}
                    </p>
                    {candidate.location ? (
                      <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="size-3" aria-hidden="true" />
                        {candidate.location}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <PipelineStageBadge stage={candidate.pipeline_stage} />
                  <ParseStatusBadge status={candidate.parse_status} />
                  {confidencePct !== null ? (
                    <span className="text-xs font-medium text-foreground tabular-nums">
                      {confidencePct}% conf
                    </span>
                  ) : null}
                </div>

                {topSkills.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {topSkills.map((skill) =>
                      onSelectSkill ? (
                        <button
                          key={skill}
                          type="button"
                          onClick={() => onSelectSkill(skill)}
                          className="inline-flex min-h-8 cursor-pointer items-center rounded-md border border-border bg-background px-2 py-0.5 text-xs font-medium text-foreground transition-colors hover:border-hp-accent/40 hover:bg-hp-accent-soft hover:text-hp-accent-text"
                        >
                          {skill}
                        </button>
                      ) : (
                        <Badge key={skill} variant="secondary">
                          {skill}
                        </Badge>
                      )
                    )}
                    {extraSkills > 0 ? (
                      <Badge variant="outline" className="text-muted-foreground">
                        +{extraSkills}
                      </Badge>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex items-center gap-2 border-t border-border pt-3">
                  <Button asChild size="sm" variant="outline" className="min-h-10 flex-1">
                    <Link href={`/candidates/${candidate.id}`}>
                      View Profile
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  </Button>
                  {canDelete ? (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() => onRequestDelete(candidate)}
                      aria-label={`Delete ${candidate.full_name}`}
                      className="text-hp-error-text hover:bg-hp-error-soft"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          }}
        />
      </div>

      {/* Desktop table */}
      <Card className="hidden overflow-hidden py-0 md:block">
        <CardContent className="p-0">
          <Table>
            <TableHeader className="bg-background">
              <TableRow className="hover:bg-background">
                <TableHead className="pl-5">Candidate</TableHead>
                <TableHead>Stage</TableHead>
                <TableHead>Resume Status</TableHead>
                <TableHead>Skills</TableHead>
                <TableHead>Experience</TableHead>
                <TableHead className="pr-5 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((candidate) => {
                const topSkills = candidate.skills.slice(0, 3);
                const extraSkills = Math.max(0, candidate.skills.length - 3);
                const confidencePct =
                  typeof candidate.confidence_score === "number"
                    ? Math.round(candidate.confidence_score * 100)
                    : null;

                return (
                  <TableRow key={candidate.id}>
                    <TableCell className="pl-5 whitespace-normal">
                      <div className="flex items-start gap-3">
                        <Avatar className="mt-0.5 size-9 shrink-0 border border-border">
                          <AvatarFallback className="bg-hp-accent-soft text-xs font-semibold text-hp-accent-text">
                            {getCandidateInitials(candidate.full_name)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/candidates/${candidate.id}`}
                              className="font-semibold text-foreground transition-colors hover:text-hp-accent-text"
                            >
                              {candidate.full_name}
                            </Link>
                            {candidate.prompt_injection_flagged ? (
                              <PromptInjectionBadge flagged compact />
                            ) : null}
                          </div>
                          <p className="truncate text-xs text-muted-foreground">
                            {candidate.current_title || "Title not extracted"}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            {candidate.location ? (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="size-3" aria-hidden="true" />
                                {candidate.location}
                              </span>
                            ) : null}
                            {candidate.email ? (
                              <span className="truncate">{candidate.email}</span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </TableCell>

                    <TableCell>
                      <PipelineStageBadge stage={candidate.pipeline_stage} />
                    </TableCell>

                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <ParseStatusBadge status={candidate.parse_status} />
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <FileText className="size-3" aria-hidden="true" />
                            {candidate.resume_count} file
                            {candidate.resume_count === 1 ? "" : "s"}
                          </span>
                          {confidencePct !== null ? (
                            <span className="font-medium text-foreground">
                              · {confidencePct}% conf
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </TableCell>

                    <TableCell className="max-w-xs whitespace-normal">
                      {topSkills.length === 0 ? (
                        <span className="text-xs text-muted-foreground">—</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {topSkills.map((skill) =>
                            onSelectSkill ? (
                              <button
                                key={skill}
                                type="button"
                                onClick={() => onSelectSkill(skill)}
                                className="inline-flex items-center rounded-md border border-border bg-background px-2 py-0.5 text-xs font-medium text-foreground transition-colors hover:border-hp-accent/40 hover:bg-hp-accent-soft hover:text-hp-accent-text cursor-pointer"
                                title={`Filter by ${skill}`}
                              >
                                {skill}
                              </button>
                            ) : (
                              <Badge key={skill} variant="secondary">
                                {skill}
                              </Badge>
                            )
                          )}
                          {extraSkills > 0 ? (
                            <Badge variant="outline" className="text-muted-foreground">
                              +{extraSkills}
                            </Badge>
                          ) : null}
                        </div>
                      )}
                    </TableCell>

                    <TableCell className="text-xs text-foreground">
                      {typeof candidate.years_experience === "number"
                        ? `${candidate.years_experience} yrs`
                        : "—"}
                    </TableCell>

                    <TableCell className="pr-5 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/candidates/${candidate.id}`}>
                            Profile
                            <ArrowRight className="size-3.5" aria-hidden="true" />
                          </Link>
                        </Button>
                        {canDelete ? (
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            onClick={() => onRequestDelete(candidate)}
                            aria-label={`Delete ${candidate.full_name}`}
                            className="text-hp-error-text hover:bg-hp-error-soft"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <span>
            Showing{" "}
            <strong className="font-semibold text-foreground">
              {pagination.startItem}–{pagination.endItem}
            </strong>{" "}
            of{" "}
            <strong className="font-semibold text-foreground">
              {pagination.total}
            </strong>{" "}
            candidates
          </span>
          <div className="flex items-center gap-1.5">
            <span>Rows:</span>
            <Select
              value={String(pageSize)}
              onValueChange={(val) => onPageSizeChange(Number(val))}
            >
              <SelectTrigger
                size="sm"
                className="h-9 w-18 text-xs md:h-8"
                aria-label="Rows per page"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="10">10</SelectItem>
                <SelectItem value="20">20</SelectItem>
                <SelectItem value="50">50</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!pagination.hasPrevious}
            onClick={() => onPageChange(pagination.page - 1)}
          >
            <ChevronLeft className="size-3.5" aria-hidden="true" />
            Prev
          </Button>
          {pagination.pageNumbers.map((pageNum) => (
            <Button
              key={pageNum}
              type="button"
              size="sm"
              variant={pageNum === pagination.page ? "accent" : "outline"}
              onClick={() => onPageChange(pageNum)}
              aria-current={pageNum === pagination.page ? "page" : undefined}
              className="min-w-9 px-2 md:min-w-8"
            >
              {pageNum}
            </Button>
          ))}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!pagination.hasNext}
            onClick={() => onPageChange(pagination.page + 1)}
          >
            Next
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </motion.div>
  );
}
