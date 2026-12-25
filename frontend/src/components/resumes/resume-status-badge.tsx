"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CopyCheck,
  Loader2,
  ScanText,
  XCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { ResumeSummary } from "@/lib/phase3-types";

export type ResumeDisplayStatus =
  | "uploading"
  | "pending"
  | "processing"
  | "parsed"
  | "duplicate"
  | "failed";

export interface ResumeStatusMeta {
  label: string;
  badgeVariant:
    | "default"
    | "accent"
    | "teal"
    | "secondary"
    | "destructive"
    | "outline";
  description: string;
}

export const RESUME_STATUS_META: Record<ResumeDisplayStatus, ResumeStatusMeta> =
  {
    uploading: {
      label: "Uploading",
      badgeVariant: "accent",
      description: "Transferring document securely to private storage.",
    },
    pending: {
      label: "Pending",
      badgeVariant: "secondary",
      description: "Queued for text extraction and AI parsing.",
    },
    processing: {
      label: "Processing",
      badgeVariant: "accent",
      description: "Extracting text and running structured Gemini parsing.",
    },
    parsed: {
      label: "Parsed",
      badgeVariant: "teal",
      description: "Structured candidate profile extracted and indexed.",
    },
    duplicate: {
      label: "Duplicate",
      badgeVariant: "outline",
      description: "Matching SHA-256 checksum already exists in this workspace.",
    },
    failed: {
      label: "Failed",
      badgeVariant: "destructive",
      description: "Extraction or parsing failed; review error details or retry.",
    },
  };

export function getResumeFailureSummary(params: {
  errorCode?: string | null;
  errorMessage?: string | null;
  ocrStatus?: string | null;
  isScanned?: boolean;
}): {
  title: string;
  detail: string;
  isOcrUnavailable: boolean;
} | null {
  const { errorCode, errorMessage, ocrStatus, isScanned } = params;
  if (!errorCode && !errorMessage && ocrStatus !== "unavailable" && ocrStatus !== "failed") {
    return null;
  }

  const isOcrUnavailable =
    errorCode === "scanned_pdf_ocr_unavailable" ||
    ocrStatus === "unavailable" ||
    (Boolean(isScanned) && ocrStatus === "failed");

  if (isOcrUnavailable) {
    return {
      title: "Scanned PDF — OCR Unavailable",
      detail:
        errorMessage ||
        "This PDF appears to be scanned or image-based without selectable text, and OCR fallback is unavailable in this environment. Upload a text-selectable PDF or DOCX instead.",
      isOcrUnavailable: true,
    };
  }

  if (errorCode === "empty_or_corrupted_file") {
    return {
      title: "Corrupted or Empty Document",
      detail:
        errorMessage ||
        "The uploaded document could not be read or contained no extractable text.",
      isOcrUnavailable: false,
    };
  }

  if (errorCode === "password_protected_pdf") {
    return {
      title: "Password-Protected PDF",
      detail:
        errorMessage ||
        "Remove password protection from the PDF and re-upload or retry.",
      isOcrUnavailable: false,
    };
  }

  if (errorCode === "insufficient_resume_content") {
    return {
      title: "Insufficient Resume Content",
      detail:
        errorMessage ||
        "No verifiable candidate details could be extracted from this document.",
      isOcrUnavailable: false,
    };
  }

  if (
    errorCode === "gemini_unconfigured" ||
    errorCode === "gemini_parse_failed" ||
    Boolean(errorCode && errorCode.startsWith("gemini_"))
  ) {
    return {
      title: "AI Parsing Unavailable",
      detail:
        errorMessage ||
        "Text was extracted, but structured AI parsing failed. You can retry once AI configuration is available.",
      isOcrUnavailable: false,
    };
  }

  return {
    title: errorCode ? errorCode.replace(/_/g, " ") : "Processing Error",
    detail: errorMessage || "Resume processing failed.",
    isOcrUnavailable: false,
  };
}

export function formatConfidencePercent(score?: number | null): string {
  if (score === null || score === undefined || Number.isNaN(score)) {
    return "—";
  }
  return `${Math.round(Math.max(0, Math.min(1, score)) * 100)}%`;
}

export function formatExtractionMethod(
  method?: string | null,
  ocrStatus?: string | null
): string {
  if (!method || method === "none") {
    return ocrStatus === "unavailable" ? "OCR Unavailable" : "Not extracted";
  }
  switch (method) {
    case "pypdf":
      return "PDF Text";
    case "python_docx":
      return "DOCX";
    case "ocr":
      return "OCR";
    default:
      return method.toUpperCase();
  }
}

export function ResumeStatusBadge({
  status,
  className,
}: {
  status: ResumeDisplayStatus;
  className?: string;
}) {
  const meta = RESUME_STATUS_META[status] ?? RESUME_STATUS_META.pending;

  const icon =
    status === "uploading" || status === "processing" ? (
      <Loader2 className="size-3 animate-spin" aria-hidden="true" />
    ) : status === "parsed" ? (
      <CheckCircle2 className="size-3" aria-hidden="true" />
    ) : status === "duplicate" ? (
      <CopyCheck className="size-3 text-hp-accent-text" aria-hidden="true" />
    ) : status === "failed" ? (
      <XCircle className="size-3" aria-hidden="true" />
    ) : (
      <Clock className="size-3" aria-hidden="true" />
    );

  return (
    <Badge variant={meta.badgeVariant} className={className}>
      {icon}
      {meta.label}
    </Badge>
  );
}

export function ResumeSignalsRow({ resume }: { resume: ResumeSummary }) {
  const hasInjectionFlags =
    Array.isArray(resume.prompt_injection_flags) &&
    resume.prompt_injection_flags.length > 0;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {resume.is_scanned ? (
        <Badge
          variant="outline"
          className="border-amber-200 bg-amber-50 text-amber-800"
        >
          <ScanText className="size-3" aria-hidden="true" />
          Scanned
        </Badge>
      ) : null}
      {hasInjectionFlags ? (
        <Badge
          variant="outline"
          className="border-amber-300 bg-amber-50 text-amber-900"
          title={`Prompt injection patterns flagged: ${resume.prompt_injection_flags.join(", ")}`}
        >
          <AlertTriangle className="size-3 text-amber-600" aria-hidden="true" />
          Untrusted Text Flagged ({resume.prompt_injection_flags.length})
        </Badge>
      ) : null}
    </div>
  );
}
