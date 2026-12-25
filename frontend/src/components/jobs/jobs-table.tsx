"use client";

import Link from "next/link";
import {
  Archive,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Eye,
  MapPin,
  Pencil,
  Target,
  Trash2,
} from "lucide-react";
import { motion } from "motion/react";

import { JobStatusBadge, formatJobDate } from "@/components/jobs/job-badges";
import { MobileCardList } from "@/components/shared/mobile-card-list";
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
import type { JobSummary } from "@/lib/phase4-types";

export interface JobsTableProps {
  items: JobSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  canWrite: boolean;
  canDelete: boolean;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextPageSize: number) => void;
  onViewJob: (job: JobSummary) => void;
  onEditJob: (job: JobSummary) => void;
  onRequestArchive: (job: JobSummary) => void;
  onRequestDelete: (job: JobSummary) => void;
}

export function JobsTable({
  items,
  total,
  page,
  pageSize,
  totalPages,
  canWrite,
  canDelete,
  onPageChange,
  onPageSizeChange,
  onViewJob,
  onEditJob,
  onRequestArchive,
  onRequestDelete,
}: JobsTableProps) {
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
          keyExtractor={(job) => job.id}
          emptyMessage="No job requisitions found."
          renderItem={(job) => {
            const topSkills = job.required_skills.slice(0, 3);
            const extraSkills = Math.max(0, job.required_skills.length - 3);
            return (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <Link
                      href={`/jobs/${encodeURIComponent(job.id)}`}
                      className="block font-semibold text-foreground transition-colors hover:text-hp-accent-text"
                    >
                      {job.title}
                    </Link>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                      {job.department ? <span>{job.department}</span> : null}
                      {job.location ? <span>{job.location}</span> : null}
                      {job.employment_type ? <span>{job.employment_type}</span> : null}
                    </div>
                  </div>
                  <JobStatusBadge status={job.status} />
                </div>

                {topSkills.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {topSkills.map((skill) => (
                      <Badge key={skill} variant="secondary" className="font-normal">
                        {skill}
                      </Badge>
                    ))}
                    {extraSkills > 0 ? (
                      <Badge variant="outline" className="text-muted-foreground tabular-nums">
                        +{extraSkills}
                      </Badge>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="tabular-nums">
                    {typeof job.minimum_experience === "number"
                      ? `${job.minimum_experience}+ yrs min`
                      : "Min exp N/A"}
                  </span>
                  <Link
                    href={`/matching?jobId=${encodeURIComponent(job.id)}`}
                    className="inline-flex items-center gap-1 font-medium text-hp-accent-text hover:underline tabular-nums"
                  >
                    <Target className="size-3.5" aria-hidden="true" />
                    {job.match_count ?? 0} match{job.match_count === 1 ? "" : "es"}
                  </Link>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  <Button asChild variant="outline" size="sm" className="min-h-10 flex-1">
                    <Link href={`/jobs/${encodeURIComponent(job.id)}`}>
                      Details
                    </Link>
                  </Button>
                  <Button asChild variant="accent" size="sm" className="min-h-10 flex-1">
                    <Link href={`/matching?jobId=${encodeURIComponent(job.id)}`}>
                      Match
                    </Link>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => onViewJob(job)}
                    aria-label={`Quick view ${job.title}`}
                  >
                    <Eye className="size-4" aria-hidden="true" />
                  </Button>
                  {canWrite ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => onEditJob(job)}
                      aria-label={`Edit ${job.title}`}
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                    </Button>
                  ) : null}
                  {canDelete ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => onRequestDelete(job)}
                      aria-label={`Delete ${job.title}`}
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
                <TableHead className="pl-5">Requisition</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Mandatory skills</TableHead>
                <TableHead>Min exp</TableHead>
                <TableHead>Matches</TableHead>
                <TableHead className="pr-5 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((job) => {
                const topSkills = job.required_skills.slice(0, 3);
                const extraSkills = Math.max(0, job.required_skills.length - 3);

                return (
                  <TableRow key={job.id}>
                    <TableCell className="pl-5 whitespace-normal">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/jobs/${encodeURIComponent(job.id)}`}
                            className="text-left font-semibold text-foreground transition-colors hover:text-hp-accent-text"
                          >
                            {job.title}
                          </Link>
                          {job.ai_analyzed_at ? (
                            <Badge variant="accent">JD analyzed</Badge>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          {job.department ? (
                            <span className="inline-flex items-center gap-1">
                              <Briefcase className="size-3" aria-hidden="true" />
                              {job.department}
                            </span>
                          ) : null}
                          {job.location ? (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="size-3" aria-hidden="true" />
                              {job.location}
                            </span>
                          ) : null}
                          {job.employment_type ? (
                            <span>{job.employment_type}</span>
                          ) : null}
                          <span>Updated {formatJobDate(job.updated_at ?? job.created_at)}</span>
                        </div>
                      </div>
                    </TableCell>

                    <TableCell>
                      <JobStatusBadge status={job.status} />
                    </TableCell>

                    <TableCell className="max-w-xs whitespace-normal">
                      {topSkills.length === 0 ? (
                        <span className="text-xs text-muted-foreground">
                          No required skills listed
                        </span>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {topSkills.map((skill) => (
                            <Badge
                              key={skill}
                              variant="secondary"
                              className="font-normal"
                            >
                              {skill}
                            </Badge>
                          ))}
                          {extraSkills > 0 ? (
                            <Badge variant="outline" className="text-muted-foreground tabular-nums">
                              +{extraSkills}
                            </Badge>
                          ) : null}
                        </div>
                      )}
                      {job.preferred_skills.length > 0 ? (
                        <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                          {job.preferred_skills.length} preferred skill
                          {job.preferred_skills.length === 1 ? "" : "s"}
                        </p>
                      ) : null}
                    </TableCell>

                    <TableCell className="tabular-nums text-sm text-foreground">
                      {typeof job.minimum_experience === "number"
                        ? `${job.minimum_experience}+ yrs`
                        : "—"}
                    </TableCell>

                    <TableCell>
                      <Link
                        href={`/matching?jobId=${encodeURIComponent(job.id)}`}
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-hp-accent-text hover:underline tabular-nums"
                      >
                        <Target className="size-3.5" aria-hidden="true" />
                        {job.match_count ?? 0}
                      </Link>
                    </TableCell>

                    <TableCell className="pr-5 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => onViewJob(job)}
                          title="Quick view job details"
                          aria-label={`View ${job.title}`}
                        >
                          <Eye className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          className="h-8 px-2.5 text-xs"
                        >
                          <Link
                            href={`/matching?jobId=${encodeURIComponent(job.id)}`}
                          >
                            Match
                          </Link>
                        </Button>
                        {canWrite ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => onEditJob(job)}
                            title="Edit job"
                            aria-label={`Edit ${job.title}`}
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                          </Button>
                        ) : null}
                        {canWrite && job.status !== "archived" ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => onRequestArchive(job)}
                            title="Archive job"
                            aria-label={`Archive ${job.title}`}
                          >
                            <Archive className="size-4" aria-hidden="true" />
                          </Button>
                        ) : null}
                        {canDelete ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => onRequestDelete(job)}
                            title="Delete job"
                            aria-label={`Delete ${job.title}`}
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

      <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground sm:flex-row">
        <div className="flex flex-wrap items-center justify-center gap-3 tabular-nums">
          <span>
            Showing{" "}
            <span className="font-medium text-foreground">
              {pagination.startItem}–{pagination.endItem}
            </span>{" "}
            of{" "}
            <span className="font-medium text-foreground">
              {pagination.total}
            </span>{" "}
            requisition{pagination.total === 1 ? "" : "s"}
          </span>

          <Select
            value={String(pageSize)}
            onValueChange={(value) => onPageSizeChange(Number(value))}
          >
            <SelectTrigger
              aria-label="Rows per page"
              className="h-9 w-[108px] text-xs md:h-8"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="10">10 / page</SelectItem>
              <SelectItem value="20">20 / page</SelectItem>
              <SelectItem value="50">50 / page</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!pagination.hasPrevious}
            onClick={() => onPageChange(pagination.page - 1)}
          >
            <ChevronLeft className="size-3.5" aria-hidden="true" />
            Previous
          </Button>
          {pagination.pageNumbers.map((pageNum) => (
            <Button
              key={pageNum}
              type="button"
              variant={pageNum === pagination.page ? "default" : "outline"}
              size="sm"
              className="min-w-9 px-2 tabular-nums md:min-w-8"
              onClick={() => onPageChange(pageNum)}
            >
              {pageNum}
            </Button>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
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
