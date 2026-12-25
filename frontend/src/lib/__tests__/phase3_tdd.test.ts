import { describe, expect, it } from "vitest";

import { getResumeFailureSummary } from "@/components/resumes/resume-status-badge";
import {
  applyUploadResponseToQueue,
  buildUploadingQueueItems,
} from "@/components/resumes/resume-upload-helpers";
import { validateResumeFile } from "@/lib/resumes-api";

function makeMockFile(name: string, size: number, type: string): File {
  const blob = new Blob([new Uint8Array(Math.min(Math.max(size, 0), 16))], {
    type,
  });
  const file = new File([blob], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("Phase 3 TDD frontend alignment fixes", () => {
  it("M1: accepts application/octet-stream for PDF/DOCX and application/zip for DOCX matching backend", () => {
    const octetPdf = validateResumeFile(
      makeMockFile("resume.pdf", 2048, "application/octet-stream")
    );
    expect(octetPdf.valid).toBe(true);

    const zipDocx = validateResumeFile(
      makeMockFile("resume.docx", 2048, "application/zip")
    );
    expect(zipDocx.valid).toBe(true);

    const octetDocx = validateResumeFile(
      makeMockFile("resume.docx", 2048, "application/octet-stream")
    );
    expect(octetDocx.valid).toBe(true);

    const wrongMime = validateResumeFile(
      makeMockFile("resume.pdf", 2048, "text/plain")
    );
    expect(wrongMime.valid).toBe(false);
    expect(wrongMime.errorCode).toBe("invalid_mime_type");
  });

  it("M2: maps batch upload results strictly by index even when backend sanitizes filenames", () => {
    const files = [
      makeMockFile("a b.pdf", 1024, "application/pdf"),
      makeMockFile("a_b.pdf", 2048, "application/pdf"),
    ];
    const queue = buildUploadingQueueItems(files);
    const batchIds = queue.map((item) => item.id);

    const updated = applyUploadResponseToQueue(queue, batchIds, {
      results: [
        {
          file_name: "a_b.pdf",
          status: "failed",
          error_code: "empty_or_corrupted_file",
          error_message: "First file corrupted",
          warnings: [],
        },
        {
          file_name: "a_b.pdf",
          status: "parsed",
          candidate_id: "cand-2",
          warnings: [],
        },
      ],
      total_files: 2,
      parsed_count: 1,
      duplicate_count: 0,
      failed_count: 1,
    });

    expect(updated[0].fileName).toBe("a b.pdf");
    expect(updated[0].status).toBe("failed");
    expect(updated[0].errorCode).toBe("empty_or_corrupted_file");

    expect(updated[1].fileName).toBe("a_b.pdf");
    expect(updated[1].status).toBe("parsed");
    expect(updated[1].candidateId).toBe("cand-2");
  });

  it("M3: maps backend gemini_* failure codes and insufficient_resume_content cleanly", () => {
    for (const code of [
      "gemini_not_configured",
      "gemini_invalid_json",
      "gemini_validation_error",
      "gemini_timeout",
      "gemini_api_error",
      "gemini_empty_response",
    ]) {
      const summary = getResumeFailureSummary({
        errorCode: code,
        errorMessage: "Raw failure",
      });
      expect(summary?.title).toBe("AI Parsing Unavailable");
    }

    const insufficient = getResumeFailureSummary({
      errorCode: "insufficient_resume_content",
      errorMessage: "No candidate details extracted.",
    });
    expect(insufficient?.title).toBe("Insufficient Resume Content");
  });

  it("SEO & Security: defines strict robots rules and Next.js HTTP security headers", async () => {
    const robotsModule = await import("@/app/robots");
    const robotsConfig = robotsModule.default();
    const rules = Array.isArray(robotsConfig.rules)
      ? robotsConfig.rules[0]
      : robotsConfig.rules;

    expect(rules?.disallow).toEqual(
      expect.arrayContaining([
        "/candidates",
        "/resumes",
        "/settings",
        "/onboarding",
        "/auth/",
        "/api/",
      ])
    );

    const nextConfigModule = await import("../../../next.config");
    const headerRules = await nextConfigModule.default.headers?.();
    expect(headerRules).toBeDefined();
    const allHeaders = headerRules?.flatMap((r) => r.headers) ?? [];
    expect(allHeaders).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "X-Content-Type-Options", value: "nosniff" }),
        expect.objectContaining({ key: "X-Frame-Options", value: "DENY" }),
        expect.objectContaining({
          key: "Referrer-Policy",
          value: "strict-origin-when-cross-origin",
        }),
      ])
    );
  });
});
