"use client";

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Cpu, Loader2, RotateCcw, Save, SlidersHorizontal } from "lucide-react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { formatJobStatusLabel } from "@/components/jobs/job-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ApiError } from "@/lib/api";
import {
  analyzeJobDescription,
  createJob,
  getDefaultJobFormValues,
  getJob,
  getJobFormWeightSum,
  jobFormSchema,
  jobsQueryKeys,
  parseStringListInput,
  toJobCreatePayload,
  toJobUpdatePayload,
  updateJob,
  type JobFormValues,
} from "@/lib/jobs-api";
import {
  DEFAULT_SCORING_WEIGHTS,
  JOB_EMPLOYMENT_TYPES,
  JOB_STATUSES,
  SCORING_WEIGHT_LABELS,
  type AnalyzedJobRequirements,
  type JobDetailResponse,
  type JobSummary,
} from "@/lib/phase4-types";

export interface JobFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  job?: JobSummary | null;
  organizationId?: string;
  accessToken?: string;
  onSaved?: (savedJob: JobSummary) => void;
}

const WEIGHT_FIELDS: {
  name:
    | "weight_required_skills"
    | "weight_relevant_experience"
    | "weight_project_evidence"
    | "weight_education"
    | "weight_preferred_skills"
    | "weight_semantic_similarity";
  label: string;
}[] = [
  { name: "weight_required_skills", label: SCORING_WEIGHT_LABELS.required_skills },
  {
    name: "weight_relevant_experience",
    label: SCORING_WEIGHT_LABELS.relevant_experience,
  },
  { name: "weight_project_evidence", label: SCORING_WEIGHT_LABELS.project_evidence },
  { name: "weight_education", label: SCORING_WEIGHT_LABELS.education },
  { name: "weight_preferred_skills", label: SCORING_WEIGHT_LABELS.preferred_skills },
  {
    name: "weight_semantic_similarity",
    label: SCORING_WEIGHT_LABELS.semantic_similarity,
  },
];

const textareaClassName =
  "flex min-h-[112px] w-full rounded-md border border-border bg-white px-3 py-2 text-sm text-foreground shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-hp-accent focus-visible:ring-3 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:opacity-50";

export function JobFormSheet({
  open,
  onOpenChange,
  job,
  organizationId,
  accessToken,
  onSaved,
}: JobFormSheetProps) {
  const isEditing = Boolean(job);
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisSummary, setAnalysisSummary] =
    useState<AnalyzedJobRequirements | null>(null);

  const detailQuery = useQuery<JobDetailResponse, ApiError>({
    queryKey: jobsQueryKeys.detail(organizationId, job?.id ?? "none"),
    queryFn: ({ signal }) =>
      getJob(job!.id, organizationId, { accessToken, signal }),
    enabled: open && isEditing && Boolean(job?.id) && Boolean(accessToken),
    staleTime: 15_000,
  });

  const form = useForm<JobFormValues>({
    resolver: zodResolver(jobFormSchema),
    defaultValues: getDefaultJobFormValues(detailQuery.data ?? job),
  });

  useEffect(() => {
    if (open) {
      form.reset(getDefaultJobFormValues(detailQuery.data ?? job), {
        keepDirtyValues: true,
      });
    }
  }, [open, job, detailQuery.data, form]);

  function handleSheetOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setServerError(null);
      setAnalysisSummary(null);
    }
    onOpenChange(nextOpen);
  }

  const watchedWeights = useWatch({
    control: form.control,
    name: [
      "weight_required_skills",
      "weight_relevant_experience",
      "weight_project_evidence",
      "weight_education",
      "weight_preferred_skills",
      "weight_semantic_similarity",
    ],
  });

  const weightSum = getJobFormWeightSum({
    weight_required_skills: Number(watchedWeights[0] ?? 0),
    weight_relevant_experience: Number(watchedWeights[1] ?? 0),
    weight_project_evidence: Number(watchedWeights[2] ?? 0),
    weight_education: Number(watchedWeights[3] ?? 0),
    weight_preferred_skills: Number(watchedWeights[4] ?? 0),
    weight_semantic_similarity: Number(watchedWeights[5] ?? 0),
  });
  const isWeightsBalanced = Math.abs(weightSum - 100) <= 0.5;

  const requiredSkillsCount = parseStringListInput(
    useWatch({ control: form.control, name: "required_skills_text" }) ?? ""
  ).length;
  const preferredSkillsCount = parseStringListInput(
    useWatch({ control: form.control, name: "preferred_skills_text" }) ?? ""
  ).length;

  function resetWeightsToDefault() {
    form.setValue(
      "weight_required_skills",
      Math.round(DEFAULT_SCORING_WEIGHTS.required_skills * 100),
      { shouldDirty: true, shouldValidate: true }
    );
    form.setValue(
      "weight_relevant_experience",
      Math.round(DEFAULT_SCORING_WEIGHTS.relevant_experience * 100),
      { shouldDirty: true, shouldValidate: true }
    );
    form.setValue(
      "weight_project_evidence",
      Math.round(DEFAULT_SCORING_WEIGHTS.project_evidence * 100),
      { shouldDirty: true, shouldValidate: true }
    );
    form.setValue(
      "weight_education",
      Math.round(DEFAULT_SCORING_WEIGHTS.education * 100),
      { shouldDirty: true, shouldValidate: true }
    );
    form.setValue(
      "weight_preferred_skills",
      Math.round(DEFAULT_SCORING_WEIGHTS.preferred_skills * 100),
      { shouldDirty: true, shouldValidate: true }
    );
    form.setValue(
      "weight_semantic_similarity",
      Math.round(DEFAULT_SCORING_WEIGHTS.semantic_similarity * 100),
      { shouldDirty: true, shouldValidate: true }
    );
  }

  function normalizeWeightsTo100() {
    const current = WEIGHT_FIELDS.map((field) =>
      Math.max(0, Number(form.getValues(field.name) || 0))
    );
    const total = current.reduce((acc, value) => acc + value, 0);
    if (total <= 0) {
      resetWeightsToDefault();
      return;
    }
    const rounded = current.map((value) => Math.round((value / total) * 100));
    const diff = 100 - rounded.reduce((acc, value) => acc + value, 0);
    const largestIdx = rounded.indexOf(Math.max(...rounded));
    rounded[largestIdx] = Math.max(0, rounded[largestIdx] + diff);

    WEIGHT_FIELDS.forEach((field, idx) => {
      form.setValue(field.name, rounded[idx], {
        shouldDirty: true,
        shouldValidate: true,
      });
    });
  }

  async function handleAnalyzeDescription() {
    const descriptionText = form.getValues("description_text").trim();
    if (descriptionText.length < 20) {
      form.setError("description_text", {
        type: "manual",
        message: "Paste at least 20 characters of a job description before analyzing.",
      });
      return;
    }

    setServerError(null);
    setIsAnalyzing(true);
    try {
      const analyzed = await analyzeJobDescription(
        {
          description_text: descriptionText,
          title: form.getValues("title").trim() || null,
        },
        organizationId,
        { accessToken }
      );

      if (!form.getValues("title").trim() && analyzed.title) {
        form.setValue("title", analyzed.title, { shouldDirty: true });
      }
      if (!form.getValues("department").trim() && analyzed.department) {
        form.setValue("department", analyzed.department, { shouldDirty: true });
      }
      if (!form.getValues("location").trim() && analyzed.location) {
        form.setValue("location", analyzed.location, { shouldDirty: true });
      }
      if (analyzed.employment_type) {
        const rawEmp = analyzed.employment_type.trim().toLowerCase();
        const canonicalEmp =
          JOB_EMPLOYMENT_TYPES.find((item) => item.toLowerCase() === rawEmp) ??
          analyzed.employment_type;
        form.setValue("employment_type", canonicalEmp, {
          shouldDirty: true,
        });
      }

      form.setValue(
        "required_skills_text",
        analyzed.required_skills.join(", "),
        { shouldDirty: true }
      );
      form.setValue(
        "preferred_skills_text",
        analyzed.preferred_skills.join(", "),
        { shouldDirty: true }
      );
      form.setValue(
        "minimum_experience",
        typeof analyzed.minimum_experience === "number"
          ? String(analyzed.minimum_experience)
          : "",
        { shouldDirty: true }
      );
      form.setValue(
        "education_requirements_text",
        analyzed.education_requirements.join("\n"),
        { shouldDirty: true }
      );
      form.setValue(
        "responsibilities_text",
        analyzed.responsibilities.join("\n"),
        { shouldDirty: true }
      );

      setAnalysisSummary(analyzed);
      toast.success(
        `Extracted ${analyzed.required_skills.length} mandatory and ${analyzed.preferred_skills.length} preferred skills.`
      );
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Unable to analyze job description right now.";
      setServerError(message);
      toast.error(message);
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function onSubmit(values: JobFormValues) {
    setServerError(null);
    try {
      const analyzedAt = analysisSummary ? new Date().toISOString() : undefined;
      const saved =
        isEditing && job
          ? await updateJob(
              job.id,
              {
                ...toJobUpdatePayload(values),
                ...(analyzedAt ? { ai_analyzed_at: analyzedAt } : {}),
              },
              organizationId,
              {
                accessToken,
              }
            )
          : await createJob(
              {
                ...toJobCreatePayload(values),
                ...(analyzedAt ? { ai_analyzed_at: analyzedAt } : {}),
              },
              organizationId,
              {
                accessToken,
              }
            );

      await queryClient.invalidateQueries({ queryKey: jobsQueryKeys.lists() });
      if (isEditing && job) {
        await queryClient.invalidateQueries({
          queryKey: jobsQueryKeys.detail(organizationId, job.id),
        });
      }
      await queryClient.invalidateQueries({
        queryKey: ["dashboard", "overview"],
      });

      toast.success(
        isEditing ? `Updated "${saved.title}"` : `Created "${saved.title}"`
      );
      onSaved?.(saved);
      onOpenChange(false);
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Failed to save job requisition.";
      setServerError(message);
      toast.error(message);
    }
  }

  const isSubmitting = form.formState.isSubmitting;

  return (
    <Sheet open={open} onOpenChange={handleSheetOpenChange}>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-2xl">
        <SheetHeader className="border-b border-border px-6 py-4">
          <SheetTitle>
            {isEditing ? "Edit job requisition" : "Create job requisition"}
          </SheetTitle>
          <SheetDescription>
            Define role details, extract structured requirements from the job description, and tune rubric weights.
          </SheetDescription>
        </SheetHeader>

        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex min-h-0 flex-1 flex-col"
          noValidate
        >
          <ScrollArea className="flex-1 px-6 py-5">
            <div className="space-y-6">
              {isEditing && detailQuery.isLoading && !detailQuery.data ? (
                <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-3.5 py-2.5 text-xs text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin text-hp-accent-text" aria-hidden="true" />
                  Loading full job description and requirements...
                </div>
              ) : null}

              {serverError ? (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
                >
                  {serverError}
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="job-title">Job title</Label>
                  <Input
                    id="job-title"
                    placeholder="e.g. Senior Backend Engineer"
                    {...form.register("title")}
                  />
                  {form.formState.errors.title ? (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.title.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="job-department">Department</Label>
                  <Input
                    id="job-department"
                    placeholder="e.g. Platform Engineering"
                    {...form.register("department")}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="job-location">Location</Label>
                  <Input
                    id="job-location"
                    placeholder="e.g. Remote (US) or New York, NY"
                    {...form.register("location")}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>Employment type</Label>
                  <Controller
                    control={form.control}
                    name="employment_type"
                    render={({ field }) => (
                      <Select
                        value={field.value || "Full-time"}
                        onValueChange={field.onChange}
                      >
                        <SelectTrigger aria-label="Employment type">
                          <SelectValue placeholder="Select type" />
                        </SelectTrigger>
                        <SelectContent>
                          {JOB_EMPLOYMENT_TYPES.map((type) => (
                            <SelectItem key={type} value={type}>
                              {type}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>Requisition status</Label>
                  <Controller
                    control={form.control}
                    name="status"
                    render={({ field }) => (
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                      >
                        <SelectTrigger aria-label="Requisition status">
                          <SelectValue placeholder="Select status" />
                        </SelectTrigger>
                        <SelectContent>
                          {JOB_STATUSES.map((statusOption) => (
                            <SelectItem key={statusOption} value={statusOption}>
                              {formatJobStatusLabel(statusOption)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>
              </div>

              <Separator />

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Label htmlFor="job-description">Job description</Label>
                    <p className="text-xs text-muted-foreground">
                      Paste the full requisition text, then extract mandatory and preferred criteria.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isAnalyzing || isSubmitting}
                    onClick={() => void handleAnalyzeDescription()}
                    className="border-hp-accent/30 text-hp-accent-text hover:bg-hp-accent-soft/60 hover:text-hp-accent-text"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        Analyzing...
                      </>
                    ) : (
                      <>
                        <Cpu className="size-3.5" aria-hidden="true" />
                        Analyze job description
                      </>
                    )}
                  </Button>
                </div>

                <textarea
                  id="job-description"
                  rows={6}
                  placeholder="Describe the role, required technical skills, years of experience, preferred qualifications, and day-to-day responsibilities..."
                  className={textareaClassName}
                  {...form.register("description_text")}
                />
                {form.formState.errors.description_text ? (
                  <p className="text-xs text-red-600">
                    {form.formState.errors.description_text.message}
                  </p>
                ) : null}

                {analysisSummary ? (
                  <div className="rounded-lg border border-hp-teal/30 bg-hp-teal/5 px-3.5 py-2.5 text-xs text-foreground">
                    <div className="flex items-center justify-between gap-2 font-medium text-hp-teal-text">
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        Structured requirements populated
                      </span>
                      {analysisSummary.model_version ? (
                        <span className="font-mono text-xs text-muted-foreground">
                          {analysisSummary.model_version}
                        </span>
                      ) : null}
                    </div>
                    {analysisSummary.summary_notes.length > 0 ? (
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                        {analysisSummary.summary_notes.map((note) => (
                          <li key={note}>{note}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <Separator />

              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-foreground">
                    Structured requirements
                  </h3>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {requiredSkillsCount} mandatory · {preferredSkillsCount} preferred
                  </span>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="job-required-skills">
                      Mandatory skills (comma-separated)
                    </Label>
                    <textarea
                      id="job-required-skills"
                      rows={3}
                      placeholder="Python, FastAPI, PostgreSQL"
                      className="flex min-h-[80px] w-full rounded-md border border-border bg-white px-3 py-2 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-hp-accent focus-visible:ring-3 focus-visible:ring-ring/20"
                      {...form.register("required_skills_text")}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="job-preferred-skills">
                      Preferred skills (comma-separated)
                    </Label>
                    <textarea
                      id="job-preferred-skills"
                      rows={3}
                      placeholder="Kubernetes, Redis, Terraform"
                      className="flex min-h-[80px] w-full rounded-md border border-border bg-white px-3 py-2 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-hp-accent focus-visible:ring-3 focus-visible:ring-ring/20"
                      {...form.register("preferred_skills_text")}
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="job-min-exp">Minimum experience (years)</Label>
                    <Input
                      id="job-min-exp"
                      type="number"
                      min={0}
                      max={60}
                      step="0.5"
                      placeholder="e.g. 5"
                      className="tabular-nums"
                      {...form.register("minimum_experience")}
                    />
                    {form.formState.errors.minimum_experience ? (
                      <p className="text-xs text-red-600">
                        {form.formState.errors.minimum_experience.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="job-education">
                      Education requirements (one per line)
                    </Label>
                    <textarea
                      id="job-education"
                      rows={2}
                      placeholder="B.S. in Computer Science or equivalent practical experience"
                      className="flex min-h-[64px] w-full rounded-md border border-border bg-white px-3 py-2 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-hp-accent focus-visible:ring-3 focus-visible:ring-ring/20"
                      {...form.register("education_requirements_text")}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="job-responsibilities">
                    Key responsibilities (one per line)
                  </Label>
                  <textarea
                    id="job-responsibilities"
                    rows={3}
                    placeholder="Architect multi-tenant APIs&#10;Partner with product and recruiting leads"
                    className="flex min-h-[84px] w-full rounded-md border border-border bg-white px-3 py-2 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-hp-accent focus-visible:ring-3 focus-visible:ring-ring/20"
                    {...form.register("responsibilities_text")}
                  />
                </div>
              </div>

              <Separator />

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal
                      className="size-4 text-hp-accent-text"
                      aria-hidden="true"
                    />
                    <h3 className="text-sm font-semibold text-foreground">
                      Scoring rubric weights
                    </h3>
                    <Badge
                      variant={isWeightsBalanced ? "teal" : "outline"}
                      className={
                        isWeightsBalanced
                          ? "tabular-nums"
                          : "border-amber-300 bg-amber-50 text-amber-800 tabular-nums"
                      }
                    >
                      Total: {weightSum.toFixed(0)}%
                    </Badge>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!isWeightsBalanced ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-xs"
                        onClick={normalizeWeightsTo100}
                      >
                        Normalize to 100%
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs text-muted-foreground"
                      onClick={resetWeightsToDefault}
                    >
                      <RotateCcw className="size-3" aria-hidden="true" />
                      Defaults
                    </Button>
                  </div>
                </div>

                <div className="grid gap-3 rounded-lg border border-border bg-background p-3.5 sm:grid-cols-3">
                  {WEIGHT_FIELDS.map((field) => (
                    <div key={field.name} className="space-y-1">
                      <Label
                        htmlFor={field.name}
                        className="text-xs text-muted-foreground"
                      >
                        {field.label} (%)
                      </Label>
                      <Input
                        id={field.name}
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        className="h-8 bg-white text-sm tabular-nums"
                        {...form.register(field.name, { valueAsNumber: true })}
                      />
                    </div>
                  ))}
                </div>

                {form.formState.errors.weight_required_skills ? (
                  <p className="text-xs text-red-600">
                    {form.formState.errors.weight_required_skills.message}
                  </p>
                ) : null}
              </div>
            </div>
          </ScrollArea>

          <SheetFooter className="border-t border-border bg-white px-6 py-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="accent"
              disabled={isSubmitting || isAnalyzing}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="size-4" aria-hidden="true" />
                  {isEditing ? "Save changes" : "Create requisition"}
                </>
              )}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
