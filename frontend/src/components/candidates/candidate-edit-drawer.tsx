"use client";

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Save } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { formatStageLabel } from "@/components/candidates/candidate-badges";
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
  candidateEditFormSchema,
  candidatesQueryKeys,
  toCandidateUpdatePayload,
  updateCandidate,
  type CandidateEditFormValues,
} from "@/lib/candidates-api";
import {
  CANDIDATE_PIPELINE_STAGES,
  type CandidateDetailResponse,
  type CandidatePipelineStage,
} from "@/lib/phase3-types";

function getDefaultValues(
  candidate: CandidateDetailResponse
): CandidateEditFormValues {
  const stage = CANDIDATE_PIPELINE_STAGES.includes(
    candidate.pipeline_stage as CandidatePipelineStage
  )
    ? (candidate.pipeline_stage as CandidatePipelineStage)
    : "new";

  return {
    full_name: candidate.full_name ?? "",
    current_title: candidate.current_title ?? "",
    pipeline_stage: stage,
    location: candidate.location ?? "",
    email: candidate.email ?? "",
    phone: candidate.phone ?? "",
    years_experience:
      typeof candidate.years_experience === "number"
        ? String(candidate.years_experience)
        : "",
    summary: candidate.summary ?? "",
    skills_text: (candidate.skills ?? []).join(", "),
    linkedin_url: candidate.linkedin_url ?? "",
    github_url: candidate.github_url ?? "",
    portfolio_url: candidate.portfolio_url ?? "",
  };
}

export interface CandidateEditDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  candidate: CandidateDetailResponse;
  organizationId?: string;
  accessToken?: string;
}

export function CandidateEditDrawer({
  open,
  onOpenChange,
  candidate,
  organizationId,
  accessToken,
}: CandidateEditDrawerProps) {
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<CandidateEditFormValues>({
    resolver: zodResolver(candidateEditFormSchema),
    defaultValues: getDefaultValues(candidate),
  });

  useEffect(() => {
    if (open) {
      form.reset(getDefaultValues(candidate));
    }
  }, [open, candidate, form]);

  function handleSheetOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setServerError(null);
    }
    onOpenChange(nextOpen);
  }

  async function onSubmit(values: CandidateEditFormValues) {
    setServerError(null);
    try {
      const payload = toCandidateUpdatePayload(values);
      await updateCandidate(candidate.id, payload, organizationId, {
        accessToken,
      });
      await queryClient.invalidateQueries({
        queryKey: candidatesQueryKeys.detail(organizationId, candidate.id),
      });
      await queryClient.invalidateQueries({
        queryKey: candidatesQueryKeys.lists(),
      });
      await queryClient.invalidateQueries({
        queryKey: ["dashboard", "overview"],
      });
      toast.success(`Updated ${payload.full_name || candidate.full_name}`);
      onOpenChange(false);
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Failed to save candidate changes.";
      setServerError(message);
      toast.error(message);
    }
  }

  return (
    <Sheet open={open} onOpenChange={handleSheetOpenChange}>
      <SheetContent
        side="right"
        className="w-full gap-0 p-0 sm:max-w-xl"
      >
        <SheetHeader className="border-b border-[#E2E8F0] px-6 py-4">
          <SheetTitle>Edit Candidate Profile</SheetTitle>
          <SheetDescription>
            Update curated candidate metadata, pipeline stage, skills, and links.
          </SheetDescription>
        </SheetHeader>

        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex min-h-0 flex-1 flex-col"
          noValidate
        >
          <ScrollArea className="flex-1 px-6 py-5">
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="edit-full-name">Full name</Label>
                  <Input
                    id="edit-full-name"
                    disabled={form.formState.isSubmitting}
                    aria-invalid={Boolean(form.formState.errors.full_name)}
                    {...form.register("full_name")}
                  />
                  {form.formState.errors.full_name ? (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.full_name.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-current-title">Current title</Label>
                  <Input
                    id="edit-current-title"
                    placeholder="e.g. Senior Backend Engineer"
                    disabled={form.formState.isSubmitting}
                    aria-invalid={Boolean(form.formState.errors.current_title)}
                    {...form.register("current_title")}
                  />
                  {form.formState.errors.current_title ? (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.current_title.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-pipeline-stage">Pipeline stage</Label>
                  <Controller
                    control={form.control}
                    name="pipeline_stage"
                    render={({ field }) => (
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                        disabled={form.formState.isSubmitting}
                      >
                        <SelectTrigger id="edit-pipeline-stage">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CANDIDATE_PIPELINE_STAGES.map((stage) => (
                            <SelectItem key={stage} value={stage}>
                              {formatStageLabel(stage)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-email">Email</Label>
                  <Input
                    id="edit-email"
                    type="email"
                    placeholder="candidate@example.com"
                    disabled={form.formState.isSubmitting}
                    aria-invalid={Boolean(form.formState.errors.email)}
                    {...form.register("email")}
                  />
                  {form.formState.errors.email ? (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.email.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-phone">Phone</Label>
                  <Input
                    id="edit-phone"
                    placeholder="+1 (555) 123-4567"
                    disabled={form.formState.isSubmitting}
                    aria-invalid={Boolean(form.formState.errors.phone)}
                    {...form.register("phone")}
                  />
                  {form.formState.errors.phone ? (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.phone.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-location">Location</Label>
                  <Input
                    id="edit-location"
                    placeholder="San Francisco, CA"
                    disabled={form.formState.isSubmitting}
                    aria-invalid={Boolean(form.formState.errors.location)}
                    {...form.register("location")}
                  />
                  {form.formState.errors.location ? (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.location.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-years-exp">Years experience</Label>
                  <Input
                    id="edit-years-exp"
                    type="number"
                    step="0.5"
                    min="0"
                    max="80"
                    placeholder="e.g. 6.5"
                    disabled={form.formState.isSubmitting}
                    aria-invalid={Boolean(
                      form.formState.errors.years_experience
                    )}
                    {...form.register("years_experience")}
                  />
                  {form.formState.errors.years_experience ? (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.years_experience.message}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-skills">
                  Skills (comma-separated)
                </Label>
                <Input
                  id="edit-skills"
                  placeholder="TypeScript, Python, FastAPI, PostgreSQL"
                  disabled={form.formState.isSubmitting}
                  aria-invalid={Boolean(form.formState.errors.skills_text)}
                  {...form.register("skills_text")}
                />
                {form.formState.errors.skills_text ? (
                  <p className="text-xs text-red-600">
                    {form.formState.errors.skills_text.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-summary">Professional summary</Label>
                <textarea
                  id="edit-summary"
                  rows={4}
                  disabled={form.formState.isSubmitting}
                  aria-invalid={Boolean(form.formState.errors.summary)}
                  className="flex w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#101828] shadow-xs outline-none placeholder:text-[#667085] focus-visible:border-[#635BFF] focus-visible:ring-3 focus-visible:ring-[#635BFF]/20 disabled:cursor-not-allowed disabled:opacity-50"
                  {...form.register("summary")}
                />
                {form.formState.errors.summary ? (
                  <p className="text-xs text-red-600">
                    {form.formState.errors.summary.message}
                  </p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-1">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-linkedin">LinkedIn URL</Label>
                  <Input
                    id="edit-linkedin"
                    type="url"
                    placeholder="https://linkedin.com/in/..."
                    disabled={form.formState.isSubmitting}
                    aria-invalid={Boolean(form.formState.errors.linkedin_url)}
                    {...form.register("linkedin_url")}
                  />
                  {form.formState.errors.linkedin_url ? (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.linkedin_url.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-github">GitHub URL</Label>
                  <Input
                    id="edit-github"
                    type="url"
                    placeholder="https://github.com/..."
                    disabled={form.formState.isSubmitting}
                    aria-invalid={Boolean(form.formState.errors.github_url)}
                    {...form.register("github_url")}
                  />
                  {form.formState.errors.github_url ? (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.github_url.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-portfolio">Portfolio URL</Label>
                  <Input
                    id="edit-portfolio"
                    type="url"
                    placeholder="https://..."
                    disabled={form.formState.isSubmitting}
                    aria-invalid={Boolean(form.formState.errors.portfolio_url)}
                    {...form.register("portfolio_url")}
                  />
                  {form.formState.errors.portfolio_url ? (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.portfolio_url.message}
                    </p>
                  ) : null}
                </div>
              </div>

              {serverError ? (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                >
                  {serverError}
                </div>
              ) : null}
            </div>
          </ScrollArea>

          <SheetFooter className="border-t border-[#E2E8F0] px-6 py-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={form.formState.isSubmitting}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="accent"
              disabled={form.formState.isSubmitting}
            >
              {form.formState.isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="size-4" aria-hidden="true" />
                  Save changes
                </>
              )}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
