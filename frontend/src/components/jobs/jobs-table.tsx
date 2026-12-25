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
      <Card className="overflow-hidden py-0">
        <CardContent className="p-0">
          <Table>
            <TableHeader className="bg-[#F8FAFC]">
              <TableRow className="hover:bg-[#F8FAFC]">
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
                          <button
                            type="button"
                            onClick={() => onViewJob(job)}
                            className="cursor-pointer text-left font-semibold text-[#101828] transition-colors hover:text-[#635BFF]"
                          >
                            {job.title}
                          </button>
                          {job.ai_analyzed_at ? (
                            <Badge variant="accent" className="text-[11px]">
                              JD analyzed
                            </Badge>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#667085]">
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
                        <span className="text-xs text-[#667085]">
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
                            <Badge variant="outline" className="text-[#667085] tabular-nums">
                              +{extraSkills}
                            </Badge>
                          ) : null}
                        </div>
                      )}
                      {job.preferred_skills.length > 0 ? (
                        <p className="mt-1 text-[11px] text-[#667085] tabular-nums">
                          {job.preferred_skills.length} preferred skill
                          {job.preferred_skills.length === 1 ? "" : "s"}
                        </p>
                      ) : null}
                    </TableCell>

                    <TableCell className="tabular-nums text-sm text-[#1D2939]">
                      {typeof job.minimum_experience === "number"
                        ? `${job.minimum_experience}+ yrs`
                        : "—"}
                    </TableCell>

                    <TableCell>
                      <Link
                        href={`/matching?jobId=${encodeURIComponent(job.id)}`}
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#635BFF] hover:underline tabular-nums"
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
                          title="View job details"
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
                            className="text-red-600 hover:bg-red-50 hover:text-red-700"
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

      <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 text-xs text-[#667085] sm:flex-row">
        <div className="flex items-center gap-3 tabular-nums">
          <span>
            Showing{" "}
            <span className="font-medium text-[#101828]">
              {pagination.startItem}–{pagination.endItem}
            </span>{" "}
            of{" "}
            <span className="font-medium text-[#101828]">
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
              className="h-8 w-[108px] text-xs"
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

        <div className="flex items-center gap-1.5">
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
              className="min-w-8 px-2 tabular-nums"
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
