"use client";

import {
  AlertTriangle,
  Award,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  FolderKanban,
  GraduationCap,
  Layers,
  Quote,
  ShieldAlert,
} from "lucide-react";

import { ConfidenceIndicatorBadge } from "@/components/candidates/candidate-badges";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import type { CandidateDetailResponse } from "@/lib/phase3-types";

function formatDateRange(
  startDate?: string | null,
  endDate?: string | null,
  isCurrent?: boolean
): string {
  if (!startDate && !endDate && !isCurrent) return "Dates not specified";
  const start = startDate || "Unknown";
  const end = isCurrent ? "Present" : endDate || "Unspecified";
  return `${start} – ${end}`;
}

function isSafeHttpUrl(url?: string | null): url is string {
  if (!url) return false;
  const trimmed = url.trim().toLowerCase();
  return trimmed.startsWith("http://") || trimmed.startsWith("https://");
}

export function CandidateStructuredProfile({
  candidate,
}: {
  candidate: CandidateDetailResponse;
}) {
  const fieldConfidence = candidate.field_confidence ?? {};
  const confidenceEntries = Object.entries(fieldConfidence);
  const allInjectionFlags = Array.from(
    new Set([
      ...(candidate.prompt_injection_flags ?? []),
      ...candidate.resumes.flatMap((r) => r.prompt_injection_flags ?? []),
    ])
  );

  const overallConfidencePct =
    typeof candidate.overall_confidence === "number"
      ? Math.round(candidate.overall_confidence * 100)
      : null;

  return (
    <div className="space-y-5">
      {allInjectionFlags.length > 0 ? (
        <Card className="border-amber-300 bg-amber-50/80 py-4" role="alert">
          <CardContent className="flex items-start gap-3">
            <ShieldAlert
              className="mt-0.5 size-5 shrink-0 text-amber-700"
              aria-hidden="true"
            />
            <div className="space-y-1.5">
              <p className="text-sm font-semibold text-amber-950">
                Prompt-Injection Guard Triggered on Source Resume
              </p>
              <p className="text-xs leading-relaxed text-amber-900">
                Suspicious instruction-like text was detected and isolated inside untrusted content tags during extraction. Review extracted fields against the original document before taking pipeline actions.
              </p>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {allInjectionFlags.map((flag) => (
                  <Badge
                    key={flag}
                    variant="outline"
                    className="border-amber-300 bg-white font-mono text-xs text-amber-900"
                  >
                    {flag}
                  </Badge>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="border-b border-border">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                Executive Summary &amp; Experience Evidence
              </CardTitle>
              <CardDescription>
                Structured profile extracted with strict non-inference guardrails
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {overallConfidencePct !== null ? (
                <Badge variant="teal">
                  <CheckCircle2 className="size-3" aria-hidden="true" />
                  {overallConfidencePct}% overall confidence
                </Badge>
              ) : null}
              <ConfidenceIndicatorBadge
                confidence={fieldConfidence.summary}
                label="Summary"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {candidate.summary ? (
            <p className="text-sm leading-relaxed text-foreground">
              {candidate.summary}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              No professional summary extracted or provided yet.
            </p>
          )}

          <div className="grid gap-3 rounded-lg border border-border bg-background p-3.5 sm:grid-cols-2">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Total experience
                </p>
                <ConfidenceIndicatorBadge
                  confidence={fieldConfidence.years_experience}
                />
              </div>
              <p className="text-base font-semibold text-foreground">
                {typeof candidate.years_experience === "number"
                  ? `${candidate.years_experience} years`
                  : "Not verified"}
              </p>
              {candidate.years_experience_evidence ? (
                <p className="text-xs text-muted-foreground">
                  Evidence: {candidate.years_experience_evidence}
                </p>
              ) : null}
            </div>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Contact &amp; location confidence
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                <ConfidenceIndicatorBadge
                  confidence={fieldConfidence.full_name}
                  label="Name"
                />
                <ConfidenceIndicatorBadge
                  confidence={fieldConfidence.email}
                  label="Email"
                />
                <ConfidenceIndicatorBadge
                  confidence={fieldConfidence.location}
                  label="Location"
                />
                <ConfidenceIndicatorBadge
                  confidence={fieldConfidence.current_title}
                  label="Title"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <Layers className="size-3.5 text-hp-accent-text" aria-hidden="true" />
                Skills ({candidate.skills.length})
              </div>
              <ConfidenceIndicatorBadge
                confidence={fieldConfidence.skills}
                label="Skills"
              />
            </div>

            {candidate.skills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {candidate.skills.map((skill) => (
                  <Badge
                    key={skill}
                    variant="secondary"
                    className="border border-border bg-background text-foreground"
                  >
                    {skill}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No skills recorded.</p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-border">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Briefcase className="size-4 text-hp-accent-text" aria-hidden="true" />
              <CardTitle className="text-base">Work Experience Timeline</CardTitle>
            </div>
            <ConfidenceIndicatorBadge
              confidence={fieldConfidence.work_history ?? fieldConfidence.work_experience}
              label="History"
            />
          </div>
        </CardHeader>
        <CardContent>
          {candidate.work_history.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No work experience entries extracted yet.
            </p>
          ) : (
            <ol className="relative space-y-5 border-l border-border pl-5">
              {candidate.work_history.map((role, index) => (
                <li key={`${role.company ?? "role"}-${index}`} className="relative">
                  <span
                    className="absolute top-1.5 -left-[25px] size-2.5 rounded-full border-2 border-white bg-hp-accent"
                    aria-hidden="true"
                  />
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">
                        {role.title || "Untitled Role"}
                      </h3>
                      <p className="text-xs font-medium text-foreground">
                        {role.company || "Company not specified"}
                        {role.location ? ` · ${role.location}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="text-xs text-muted-foreground">
                        {formatDateRange(role.start_date, role.end_date, role.is_current)}
                      </Badge>
                      {typeof role.duration_months === "number" ? (
                        <Badge variant="secondary" className="text-xs">
                          {role.duration_months} mo
                        </Badge>
                      ) : null}
                    </div>
                  </div>
                  {role.summary ? (
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                      {role.summary}
                    </p>
                  ) : null}
                  {role.highlights && role.highlights.length > 0 ? (
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-foreground">
                      {role.highlights.map((item, hIdx) => (
                        <li key={hIdx}>{item}</li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <CardHeader className="border-b border-border">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GraduationCap
                  className="size-4 text-hp-teal-text"
                  aria-hidden="true"
                />
                <CardTitle className="text-base">Education</CardTitle>
              </div>
              <ConfidenceIndicatorBadge confidence={fieldConfidence.education} />
            </div>
          </CardHeader>
          <CardContent>
            {candidate.education.length === 0 ? (
              <p className="text-sm text-muted-foreground">No education records extracted.</p>
            ) : (
              <div className="space-y-4">
                {candidate.education.map((edu, index) => (
                  <div
                    key={`${edu.institution ?? "edu"}-${index}`}
                    className="rounded-lg border border-border bg-background p-3.5"
                  >
                    <p className="text-sm font-semibold text-foreground">
                      {edu.institution || "Institution not specified"}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-foreground">
                      {[edu.degree, edu.field_of_study].filter(Boolean).join(" · ") ||
                        "Degree details not specified"}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-2 text-xs text-muted-foreground">
                      <span>{formatDateRange(edu.start_date, edu.end_date)}</span>
                      {edu.gpa ? <span>· GPA {edu.gpa}</span> : null}
                      {edu.location ? <span>· {edu.location}</span> : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-border">
            <div className="flex items-center gap-2">
              <Award className="size-4 text-hp-accent-text" aria-hidden="true" />
              <CardTitle className="text-base">Certifications</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            {candidate.certifications.length === 0 ? (
              <p className="text-sm text-muted-foreground">No certifications extracted.</p>
            ) : (
              <div className="space-y-3">
                {candidate.certifications.map((cert, index) => (
                  <div
                    key={`${cert.name ?? "cert"}-${index}`}
                    className="rounded-lg border border-border bg-background p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-foreground">
                        {cert.name || "Unnamed Certification"}
                      </p>
                      {isSafeHttpUrl(cert.credential_url) ? (
                        <a
                          href={cert.credential_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-medium text-hp-accent-text hover:underline"
                        >
                          Verify
                        </a>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {cert.issuer || "Issuer not specified"}
                      {cert.issue_date ? ` · Issued ${cert.issue_date}` : ""}
                      {cert.expiry_date ? ` · Expires ${cert.expiry_date}` : ""}
                    </p>
                    {cert.credential_id ? (
                      <p className="mt-1 font-mono text-xs text-muted-foreground">
                        ID: {cert.credential_id}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {candidate.projects.length > 0 ? (
        <Card>
          <CardHeader className="border-b border-border">
            <div className="flex items-center gap-2">
              <FolderKanban
                className="size-4 text-hp-accent-text"
                aria-hidden="true"
              />
              <CardTitle className="text-base">
                Projects ({candidate.projects.length})
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {candidate.projects.map((project, index) => (
              <div
                key={`${project.name ?? "project"}-${index}`}
                className="rounded-lg border border-border bg-background p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {project.name || "Untitled Project"}
                    </p>
                    {project.role ? (
                      <p className="text-xs text-muted-foreground">{project.role}</p>
                    ) : null}
                  </div>
                  {isSafeHttpUrl(project.url) ? (
                    <a
                      href={project.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-hp-accent-text hover:underline"
                    >
                      Link
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
                {project.description ? (
                  <p className="mt-2 text-xs leading-relaxed text-foreground">
                    {project.description}
                  </p>
                ) : null}
                {project.technologies && project.technologies.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {project.technologies.map((tech) => (
                      <Badge key={tech} variant="outline" className="text-xs">
                        {tech}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="border-b border-border">
          <div className="flex items-center gap-2">
            <AlertTriangle
              className="size-4 text-amber-600"
              aria-hidden="true"
            />
            <CardTitle className="text-base">
              Confidence Audit, Uncertainty Notes &amp; Evidence
            </CardTitle>
          </div>
          <CardDescription>
            Transparent field-level verification notes and verbatim snippets from the source resume
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {confidenceEntries.length > 0 ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {confidenceEntries.map(([fieldName, item]) => (
                <div
                  key={fieldName}
                  className="flex flex-col gap-1 rounded-lg border border-border bg-background p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold capitalize text-foreground">
                      {fieldName.replace(/_/g, " ")}
                    </span>
                    <ConfidenceIndicatorBadge confidence={item} />
                  </div>
                  {item.note ? (
                    <p className="text-xs text-muted-foreground">{item.note}</p>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              No field-level confidence metadata recorded for this candidate yet.
            </p>
          )}

          {(candidate.uncertainty_notes.length > 0 ||
            candidate.extraction_notes.length > 0) && (
            <>
              <Separator />
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Uncertainty &amp; extraction notes
                </p>
                <ul className="space-y-1.5 text-xs text-foreground">
                  {[...candidate.uncertainty_notes, ...candidate.extraction_notes].map(
                    (note, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50/50 px-3 py-2"
                      >
                        <AlertTriangle
                          className="mt-0.5 size-3.5 shrink-0 text-amber-600"
                          aria-hidden="true"
                        />
                        <span>{note}</span>
                      </li>
                    )
                  )}
                </ul>
              </div>
            </>
          )}

          {candidate.evidence_snippets.length > 0 ? (
            <>
              <Separator />
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Verbatim evidence snippets
                </p>
                <div className="space-y-2">
                  {candidate.evidence_snippets.map((snippet, idx) => (
                    <blockquote
                      key={idx}
                      className="flex items-start gap-2 rounded-lg border border-border bg-background p-3 text-xs text-foreground"
                    >
                      <Quote
                        className="mt-0.5 size-3.5 shrink-0 text-hp-accent-text"
                        aria-hidden="true"
                      />
                      <span>{snippet}</span>
                    </blockquote>
                  ))}
                </div>
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
