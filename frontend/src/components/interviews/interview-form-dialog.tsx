"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Info, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ApiError } from "@/lib/api";
import {
  COMMON_TIMEZONES,
  formatDateInTimezone,
} from "@/lib/approvals-api";
import {
  checkInterviewConflicts,
  createInterview,
  toDatetimeLocalValue,
  updateInterview,
} from "@/lib/interviews-api";
import {
  INTERVIEW_STATUSES,
  INTERVIEW_TYPES,
  type InterviewConflictItem,
  type InterviewEventItem,
  type InterviewStatus,
  type InterviewType,
} from "@/lib/phase6-types";

interface OptionItem {
  id: string;
  label: string;
}

export interface InterviewFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  interview?: InterviewEventItem | null;
  defaultDateIso?: string | null;
  candidates: readonly OptionItem[];
  jobs: readonly OptionItem[];
  organizationId?: string;
  accessToken?: string;
  onSaved: () => void;
}

const NONE_VALUE = "__none__";

function buildInitialDates(defaultDateIso?: string | null): {
  start: string;
  end: string;
} {
  const baseDate = defaultDateIso
    ? new Date(`${defaultDateIso}T10:00:00`)
    : new Date(Date.now() + 24 * 60 * 60 * 1000);
  if (!defaultDateIso) {
    baseDate.setMinutes(0, 0, 0);
  }
  const endDate = new Date(baseDate.getTime() + 45 * 60 * 1000);
  return {
    start: toDatetimeLocalValue(baseDate.toISOString()),
    end: toDatetimeLocalValue(endDate.toISOString()),
  };
}

function InterviewFormBody({
  interview,
  defaultDateIso,
  candidates,
  jobs,
  organizationId,
  accessToken,
  onOpenChange,
  onSaved,
}: Omit<InterviewFormDialogProps, "open">) {
  const isEditing = Boolean(interview);
  const initialDates = interview
    ? {
        start: toDatetimeLocalValue(interview.scheduled_start),
        end: toDatetimeLocalValue(interview.scheduled_end),
      }
    : buildInitialDates(defaultDateIso);

  const [candidateId, setCandidateId] = useState(
    interview?.candidate_id ?? candidates[0]?.id ?? ""
  );
  const [jobId, setJobId] = useState(interview?.job_id ?? "");
  const [scheduledStart, setScheduledStart] = useState(initialDates.start);
  const [scheduledEnd, setScheduledEnd] = useState(initialDates.end);
  const [timezone, setTimezone] = useState(
    interview?.timezone ||
      (typeof Intl !== "undefined"
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : "UTC") ||
      "UTC"
  );
  const [interviewType, setInterviewType] = useState<InterviewType>(
    interview &&
      (INTERVIEW_TYPES as readonly string[]).includes(interview.interview_type)
      ? (interview.interview_type as InterviewType)
      : "video"
  );
  const [status, setStatus] = useState<InterviewStatus>(
    interview?.status ?? "scheduled"
  );
  const [interviewerName, setInterviewerName] = useState(
    interview?.interviewer_name ?? ""
  );
  const [interviewerEmail, setInterviewerEmail] = useState(
    interview?.interviewer_email ?? ""
  );
  const [meetingLink, setMeetingLink] = useState(interview?.meeting_link ?? "");
  const [notes, setNotes] = useState(interview?.notes ?? "");
  const [conflictState, setConflictState] = useState<{
    key: string;
    items: InterviewConflictItem[];
    checking: boolean;
  }>({ key: "", items: [], checking: false });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const conflictQueryKey = `${scheduledStart}|${scheduledEnd}|${candidateId}|${interviewerEmail.trim()}|${timezone}`;

  useEffect(() => {
    const startDate = scheduledStart ? new Date(scheduledStart) : null;
    const endDate = scheduledEnd ? new Date(scheduledEnd) : null;
    if (
      !startDate ||
      !endDate ||
      Number.isNaN(startDate.getTime()) ||
      Number.isNaN(endDate.getTime()) ||
      endDate <= startDate
    ) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setConflictState((prev) => ({ ...prev, key: conflictQueryKey, checking: true }));
      checkInterviewConflicts(
        {
          scheduled_start: startDate.toISOString(),
          scheduled_end: endDate.toISOString(),
          exclude_interview_id: interview?.id ?? null,
          candidate_id: candidateId || null,
          interviewer_email: interviewerEmail.trim() || null,
          timezone,
        },
        { organizationId, accessToken, signal: controller.signal }
      )
        .then((res) => {
          setConflictState({
            key: conflictQueryKey,
            items: res.conflicts,
            checking: false,
          });
        })
        .catch(() => {
          setConflictState((prev) =>
            prev.key === conflictQueryKey ? { ...prev, checking: false } : prev
          );
        });
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    conflictQueryKey,
    scheduledStart,
    scheduledEnd,
    interviewerEmail,
    candidateId,
    timezone,
    interview?.id,
    organizationId,
    accessToken,
  ]);

  const activeConflicts =
    conflictState.key === conflictQueryKey ? conflictState.items : [];
  const checkingConflicts =
    conflictState.key === conflictQueryKey && conflictState.checking;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    if (!isEditing && !candidateId) {
      setFormError("Select a candidate for this interview.");
      return;
    }
    const startDate = new Date(scheduledStart);
    const endDate = new Date(scheduledEnd);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      setFormError("Provide valid start and end times.");
      return;
    }
    if (endDate <= startDate) {
      setFormError("End time must be after start time.");
      return;
    }

    setSubmitting(true);
    try {
      if (interview) {
        await updateInterview(
          interview.id,
          {
            scheduled_start: startDate.toISOString(),
            scheduled_end: endDate.toISOString(),
            timezone,
            interview_type: interviewType,
            interviewer_name: interviewerName.trim() || null,
            interviewer_email: interviewerEmail.trim() || null,
            meeting_link: meetingLink.trim() || null,
            status,
            notes: notes.trim() || null,
          },
          { organizationId, accessToken }
        );
        toast.success("Interview updated.");
      } else {
        await createInterview(
          {
            candidate_id: candidateId,
            job_id: jobId || null,
            scheduled_start: startDate.toISOString(),
            scheduled_end: endDate.toISOString(),
            timezone,
            interview_type: interviewType,
            interviewer_name: interviewerName.trim() || null,
            interviewer_email: interviewerEmail.trim() || null,
            meeting_link: meetingLink.trim() || null,
            notes: notes.trim() || null,
          },
          { organizationId, accessToken }
        );
        toast.success(
          "Interview scheduled (demo calendar — not synced externally)."
        );
      }
      onSaved();
      onOpenChange(false);
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Unable to save interview.";
      setFormError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div
        role="note"
        className="flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800"
      >
        <Info className="size-3.5 shrink-0" aria-hidden="true" />
        Demo Calendar mode — events are stored locally and not synced to an
        external calendar.
      </div>

      {!isEditing ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="iv-candidate">Candidate</Label>
            <Select value={candidateId} onValueChange={setCandidateId}>
              <SelectTrigger id="iv-candidate" className="w-full">
                <SelectValue placeholder="Select candidate" />
              </SelectTrigger>
              <SelectContent>
                {candidates.map((cand) => (
                  <SelectItem key={cand.id} value={cand.id}>
                    {cand.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="iv-job">Job (optional)</Label>
            <Select
              value={jobId || NONE_VALUE}
              onValueChange={(val) => setJobId(val === NONE_VALUE ? "" : val)}
            >
              <SelectTrigger id="iv-job" className="w-full">
                <SelectValue placeholder="Select job" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>No job linked</SelectItem>
                {jobs.map((job) => (
                  <SelectItem key={job.id} value={job.id}>
                    {job.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="iv-start">Start</Label>
          <Input
            id="iv-start"
            type="datetime-local"
            value={scheduledStart}
            onChange={(e) => setScheduledStart(e.target.value)}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="iv-end">End</Label>
          <Input
            id="iv-end"
            type="datetime-local"
            value={scheduledEnd}
            onChange={(e) => setScheduledEnd(e.target.value)}
            required
          />
        </div>
      </div>

      {checkingConflicts ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="size-3 animate-spin" aria-hidden="true" />
          Checking calendar conflicts...
        </p>
      ) : activeConflicts.length > 0 ? (
        <div
          role="alert"
          className="space-y-1.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"
        >
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
            {activeConflicts.length} scheduling{" "}
            {activeConflicts.length === 1 ? "conflict" : "conflicts"} detected
          </p>
          <ul className="space-y-1 text-xs">
            {activeConflicts.map((conflict) => (
              <li key={conflict.id}>
                {conflict.candidate_name ?? "Interview"} —{" "}
                {formatDateInTimezone(conflict.scheduled_start, timezone)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="iv-tz">Timezone</Label>
          <Select value={timezone} onValueChange={setTimezone}>
            <SelectTrigger id="iv-tz" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COMMON_TIMEZONES.some((tz) => tz.value === timezone) ? null : (
                <SelectItem value={timezone}>{timezone}</SelectItem>
              )}
              {COMMON_TIMEZONES.map((tz) => (
                <SelectItem key={tz.value} value={tz.value}>
                  {tz.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="iv-type">Interview type</Label>
          <Select
            value={interviewType}
            onValueChange={(val) => setInterviewType(val as InterviewType)}
          >
            <SelectTrigger id="iv-type" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {INTERVIEW_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {type.charAt(0).toUpperCase() + type.slice(1)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {isEditing ? (
        <div className="space-y-1.5">
          <Label htmlFor="iv-status">Status</Label>
          <Select
            value={status}
            onValueChange={(val) => setStatus(val as InterviewStatus)}
          >
            <SelectTrigger id="iv-status" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {INTERVIEW_STATUSES.map((st) => (
                <SelectItem key={st} value={st}>
                  {st.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="iv-interviewer-name">Interviewer name</Label>
          <Input
            id="iv-interviewer-name"
            value={interviewerName}
            onChange={(e) => setInterviewerName(e.target.value)}
            placeholder="Jordan Patel"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="iv-interviewer-email">Interviewer email</Label>
          <Input
            id="iv-interviewer-email"
            type="email"
            value={interviewerEmail}
            onChange={(e) => setInterviewerEmail(e.target.value)}
            placeholder="jordan@company.com"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="iv-link">Meeting link (optional)</Label>
        <Input
          id="iv-link"
          type="url"
          value={meetingLink}
          onChange={(e) => setMeetingLink(e.target.value)}
          placeholder="https://meet.example.com/interview"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="iv-notes">Notes (optional)</Label>
        <textarea
          id="iv-notes"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Focus areas or rubric reminders"
          className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none focus-visible:border-hp-accent focus-visible:ring-2 focus-visible:ring-ring/20"
        />
      </div>

      {formError ? (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          {formError}
        </p>
      ) : null}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
          disabled={submitting}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={submitting}
          className="bg-hp-accent text-white hover:bg-hp-accent-hover"
        >
          {submitting ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : null}
          {isEditing ? "Save changes" : "Schedule interview"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function InterviewFormDialog({
  open,
  onOpenChange,
  interview,
  defaultDateIso,
  candidates,
  jobs,
  organizationId,
  accessToken,
  onSaved,
}: InterviewFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {interview ? "Edit or reschedule interview" : "Schedule interview"}
          </DialogTitle>
          <DialogDescription>
            Coordinate time, timezone, and interviewer details with automatic
            conflict checks.
          </DialogDescription>
        </DialogHeader>

        {open ? (
          <InterviewFormBody
            key={`${interview?.id ?? "new"}-${defaultDateIso ?? ""}`}
            interview={interview}
            defaultDateIso={defaultDateIso}
            candidates={candidates}
            jobs={jobs}
            organizationId={organizationId}
            accessToken={accessToken}
            onOpenChange={onOpenChange}
            onSaved={onSaved}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
