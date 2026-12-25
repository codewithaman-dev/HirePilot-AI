import { afterEach, describe, expect, it, vi } from "vitest";

import {
  applyRetryResultToQueue,
  applyUploadErrorToQueue,
  applyUploadResponseToQueue,
  buildRejectedQueueItems,
  buildUploadingQueueItems,
  getDuplicateQueueItems,
  updateQueueUploadProgress,
} from "@/components/resumes/resume-upload-helpers";
import {
  formatConfidencePercent,
  formatExtractionMethod,
  getResumeFailureSummary,
} from "@/components/resumes/resume-status-badge";
import { ApiError } from "@/lib/api";
import {
  candidateDetailResponseSchema,
  candidateListResponseSchema,
  candidateUpdateInputSchema,
  resumeDeleteResponseSchema,
  resumeListResponseSchema,
  resumeSignedUrlResponseSchema,
  resumeUploadResponseSchema,
} from "@/lib/phase3-types";
import {
  MAX_RESUME_FILE_SIZE_BYTES,
  deleteResume,
  getResumeSignedUrl,
  listResumes,
  retryResume,
  uploadResumes,
  validateResumeFile,
  validateResumeFiles,
} from "@/lib/resumes-api";

function makeMockFile(
  name: string,
  size: number,
  type: string
): File {
  const safeSize = Math.max(0, size);
  const blob = new Blob([new Uint8Array(Math.min(safeSize, 32))], { type });
  const file = new File([blob], name, { type });
  Object.defineProperty(file, "size", { value: safeSize });
  return file;
}

describe("Phase 3 resume client-side validation", () => {
  it("accepts valid PDF and DOCX files within 10 MB", () => {
    const pdf = validateResumeFile(
      makeMockFile("jane-doe.pdf", 256_000, "application/pdf")
    );
    expect(pdf.valid).toBe(true);
    expect(pdf.extension).toBe(".pdf");

    const docx = validateResumeFile(
      makeMockFile(
        "john-smith.DOCX",
        MAX_RESUME_FILE_SIZE_BYTES,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      )
    );
    expect(docx.valid).toBe(true);
    expect(docx.extension).toBe(".docx");

    const emptyMimeDocx = validateResumeFile(
      makeMockFile("windows-upload.docx", 12_000, "")
    );
    expect(emptyMimeDocx.valid).toBe(true);
  });

  it("rejects unsupported extensions, mismatched MIME types, empty files, and >10MB files", () => {
    const txt = validateResumeFile(
      makeMockFile("resume.txt", 1024, "text/plain")
    );
    expect(txt.valid).toBe(false);
    expect(txt.errorCode).toBe("unsupported_extension");

    const badMime = validateResumeFile(
      makeMockFile("spoofed.pdf", 1024, "text/plain")
    );
    expect(badMime.valid).toBe(false);
    expect(badMime.errorCode).toBe("invalid_mime_type");

    const empty = validateResumeFile(
      makeMockFile("empty.pdf", 0, "application/pdf")
    );
    expect(empty.valid).toBe(false);
    expect(empty.errorCode).toBe("empty_file");

    const oversized = validateResumeFile(
      makeMockFile(
        "huge.pdf",
        MAX_RESUME_FILE_SIZE_BYTES + 1,
        "application/pdf"
      )
    );
    expect(oversized.valid).toBe(false);
    expect(oversized.errorCode).toBe("file_too_large");
  });

  it("partitions valid and rejected files cleanly in batch validation", () => {
    const files = [
      makeMockFile("valid.pdf", 4096, "application/pdf"),
      makeMockFile("notes.txt", 512, "text/plain"),
      makeMockFile("blank.docx", 0, ""),
    ];

    const result = validateResumeFiles(files);
    expect(result.validFiles).toHaveLength(1);
    expect(result.validFiles[0].name).toBe("valid.pdf");
    expect(result.rejected).toHaveLength(2);
    expect(result.rejected.map((r) => r.errorCode)).toEqual([
      "unsupported_extension",
      "empty_file",
    ]);
  });
});

describe("Phase 3 Zod schemas", () => {
  it("parses resume list, upload, signed URL, and delete responses", () => {
    const list = resumeListResponseSchema.parse({
      items: [
        {
          id: "11111111-1111-1111-1111-111111111111",
          organization_id: "22222222-2222-2222-2222-222222222222",
          candidate_id: "33333333-3333-3333-3333-333333333333",
          candidate_name: "Priya Nair",
          file_name: "priya_nair.pdf",
          mime_type: "application/pdf",
          file_size_bytes: 184320,
          sha256_hash: "abc123",
          storage_bucket: "resumes",
          storage_path: "2222/1111/priya_nair.pdf",
          parse_status: "parsed",
          extraction_method: "pypdf",
          is_scanned: false,
          ocr_attempted: false,
          ocr_status: "not_needed",
          page_count: 2,
          char_count: 4200,
          confidence_score: 0.94,
          prompt_injection_flags: [],
          retry_count: 0,
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
      total_pages: 1,
    });
    expect(list.items[0].parse_status).toBe("parsed");
    expect(list.items[0].confidence_score).toBe(0.94);

    const upload = resumeUploadResponseSchema.parse({
      results: [
        {
          file_name: "dup.pdf",
          status: "duplicate",
          duplicate_match: {
            resume_id: "44444444-4444-4444-4444-444444444444",
            candidate_id: "33333333-3333-3333-3333-333333333333",
            file_name: "dup.pdf",
            sha256_hash: "deadbeef",
            parse_status: "parsed",
            created_at: "2026-12-19T12:00:00Z",
          },
          warnings: ["Exact SHA-256 match found"],
        },
      ],
      total_files: 1,
      parsed_count: 0,
      duplicate_count: 1,
      failed_count: 0,
    });
    expect(upload.results[0].status).toBe("duplicate");
    expect(upload.results[0].duplicate_match?.sha256_hash).toBe("deadbeef");

    const signed = resumeSignedUrlResponseSchema.parse({
      resume_id: "11111111-1111-1111-1111-111111111111",
      file_name: "priya_nair.pdf",
      mime_type: "application/pdf",
      signed_url: "https://example.supabase.co/storage/v1/object/sign/resumes/x",
      expires_in: 300,
    });
    expect(signed.expires_in).toBe(300);

    const del = resumeDeleteResponseSchema.parse({
      deleted: true,
      resume_id: "11111111-1111-1111-1111-111111111111",
      organization_id: "22222222-2222-2222-2222-222222222222",
    });
    expect(del.deleted).toBe(true);
  });

  it("parses candidate list, detail, and update input schemas", () => {
    const list = candidateListResponseSchema.parse({
      items: [
        {
          id: "33333333-3333-3333-3333-333333333333",
          organization_id: "22222222-2222-2222-2222-222222222222",
          full_name: "Priya Nair",
          current_title: "Principal ML Engineer",
          skills: ["Python", "PyTorch"],
          pipeline_stage: "parsed",
          parse_status: "parsed",
          resume_count: 1,
          confidence_score: 0.91,
          prompt_injection_flagged: false,
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
      total_pages: 1,
    });
    expect(list.items[0].skills).toEqual(["Python", "PyTorch"]);

    const detail = candidateDetailResponseSchema.parse({
      id: "33333333-3333-3333-3333-333333333333",
      organization_id: "22222222-2222-2222-2222-222222222222",
      full_name: "Priya Nair",
      pipeline_stage: "parsed",
      work_history: [
        {
          company: "Acme AI",
          title: "Staff ML Engineer",
          is_current: true,
          highlights: ["Led RAG evaluation pipeline"],
        },
      ],
      field_confidence: {
        full_name: { score: 0.99, status: "verified", note: null },
      },
      resumes: [],
    });
    expect(detail.field_confidence.full_name.status).toBe("verified");

    expect(
      candidateUpdateInputSchema.safeParse({
        full_name: "Priya Nair",
        email: "priya@example.com",
        linkedin_url: "https://linkedin.com/in/priyanair",
        pipeline_stage: "matched",
      }).success
    ).toBe(true);

    expect(
      candidateUpdateInputSchema.safeParse({
        linkedin_url: "ftp://invalid.example.com",
      }).success
    ).toBe(false);
  });
});

describe("Phase 3 duplicate, OCR, and error state handling", () => {
  it("builds failure details clearly for scanned/OCR-unavailable and corrupted resumes", () => {
    const ocrUnavailable = getResumeFailureSummary({
      errorCode: "scanned_pdf_ocr_unavailable",
      ocrStatus: "unavailable",
      isScanned: true,
    });
    expect(ocrUnavailable?.isOcrUnavailable).toBe(true);
    expect(ocrUnavailable?.title).toContain("OCR Unavailable");

    const corrupted = getResumeFailureSummary({
      errorCode: "empty_or_corrupted_file",
      errorMessage: "PDF header missing",
    });
    expect(corrupted?.isOcrUnavailable).toBe(false);
    expect(corrupted?.detail).toBe("PDF header missing");

    expect(formatConfidencePercent(0.876)).toBe("88%");
    expect(formatConfidencePercent(null)).toBe("—");
    expect(formatExtractionMethod("python_docx", "not_needed")).toBe("DOCX");
  });

  it("tracks upload progress, duplicate detection, error fallback, and retry transitions", () => {
    const rejected = buildRejectedQueueItems([
      {
        valid: false,
        fileName: "bad.txt",
        errorCode: "unsupported_extension",
        errorMessage: "Only .pdf and .docx resumes are allowed.",
      },
    ]);
    expect(rejected[0].status).toBe("failed");

    const file1 = makeMockFile("dup.pdf", 1024, "application/pdf");
    const file2 = makeMockFile("scan.pdf", 2048, "application/pdf");
    const uploading = buildUploadingQueueItems([file1, file2]);
    const batchIds = uploading.map((item) => item.id);

    const at50 = updateQueueUploadProgress(
      uploading,
      new Set(batchIds),
      50
    );
    expect(at50[0].status).toBe("uploading");
    expect(at50[0].progress).toBe(50);

    const at100 = updateQueueUploadProgress(at50, new Set(batchIds), 100);
    expect(at100[0].status).toBe("processing");

    const afterServer = applyUploadResponseToQueue(at100, batchIds, {
      results: [
        {
          file_name: "dup.pdf",
          status: "duplicate",
          duplicate_match: {
            resume_id: "r-dup",
            candidate_id: "c-1",
            file_name: "dup.pdf",
            sha256_hash: "hash1",
            parse_status: "parsed",
            created_at: "2026-12-19T10:00:00Z",
          },
          warnings: [],
        },
        {
          file_name: "scan.pdf",
          status: "failed",
          resume: {
            id: "r-scan",
            organization_id: "org-1",
            file_name: "scan.pdf",
            mime_type: "application/pdf",
            file_size_bytes: 2048,
            storage_bucket: "resumes",
            storage_path: "org-1/r-scan/scan.pdf",
            parse_status: "failed",
            is_scanned: true,
            ocr_attempted: true,
            ocr_status: "unavailable",
            error_code: "scanned_pdf_ocr_unavailable",
            error_message: "OCR engine missing",
            prompt_injection_flags: [],
            retry_count: 0,
          },
          error_code: "scanned_pdf_ocr_unavailable",
          error_message: "OCR engine missing",
          warnings: [],
        },
      ],
      total_files: 2,
      parsed_count: 0,
      duplicate_count: 1,
      failed_count: 1,
    });

    const duplicates = getDuplicateQueueItems(afterServer);
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0].duplicateMatch?.resume_id).toBe("r-dup");

    expect(afterServer[1].status).toBe("failed");
    expect(afterServer[1].ocrStatus).toBe("unavailable");

    const afterRetry = applyRetryResultToQueue(afterServer, "r-scan", {
      file_name: "scan.pdf",
      status: "parsed",
      candidate_id: "c-2",
      warnings: [],
    });
    expect(afterRetry[1].status).toBe("parsed");
    expect(afterRetry[1].candidateId).toBe("c-2");

    const afterNetErr = applyUploadErrorToQueue(
      uploading,
      batchIds,
      "network_error",
      "Connection dropped"
    );
    expect(afterNetErr.every((item) => item.status === "failed")).toBe(true);
    expect(afterNetErr[0].errorMessage).toBe("Connection dropped");
  });
});

describe("Phase 3 resumes API client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uploads resumes via XMLHttpRequest with auth headers, replace_duplicate, and progress updates", async () => {
    const progressEvents: number[] = [];
    const sentHeaders: Record<string, string> = {};
    let openedMethod = "";
    let openedUrl = "";
    let sentBody: FormData | null = null;

    class MockXMLHttpRequest {
      upload: { onprogress: ((e: ProgressEvent) => void) | null } = {
        onprogress: null,
      };
      status = 200;
      responseText = JSON.stringify({
        results: [
          {
            file_name: "alex.pdf",
            status: "parsed",
            candidate_id: "cand-1",
            warnings: [],
          },
        ],
        total_files: 1,
        parsed_count: 1,
        duplicate_count: 0,
        failed_count: 0,
      });
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;

      open(method: string, url: string) {
        openedMethod = method;
        openedUrl = url;
      }
      setRequestHeader(name: string, value: string) {
        sentHeaders[name] = value;
      }
      getResponseHeader() {
        return "req-123";
      }
      send(body: FormData) {
        sentBody = body;
        this.upload.onprogress?.({
          lengthComputable: true,
          loaded: 50,
          total: 100,
        } as ProgressEvent);
        this.onload?.();
      }
      abort() {
        this.onabort?.();
      }
    }

    vi.stubGlobal("XMLHttpRequest", MockXMLHttpRequest);

    const file = makeMockFile("alex.pdf", 1024, "application/pdf");
    const response = await uploadResumes([file], {
      organizationId: "org-1",
      accessToken: "jwt-token",
      replaceDuplicate: true,
      onProgress: (pct) => progressEvents.push(pct),
    });

    expect(openedMethod).toBe("POST");
    expect(openedUrl).toContain("/api/v1/resumes/upload");
    expect(sentHeaders.Authorization).toBe("Bearer jwt-token");
    expect(sentHeaders["X-Organization-Id"]).toBe("org-1");
    expect((sentBody as unknown as FormData).get("replace_duplicate")).toBe(
      "true"
    );
    expect(progressEvents).toEqual([50, 100]);
    expect(response.parsed_count).toBe(1);
  });

  it("throws ApiError when uploadResumes is called without an access token", async () => {
    const file = makeMockFile("alex.pdf", 1024, "application/pdf");
    await expect(uploadResumes([file])).rejects.toBeInstanceOf(ApiError);
  });

  it("calls listResumes, retryResume, getResumeSignedUrl, and deleteResume with expected endpoints", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [],
            total: 0,
            page: 1,
            page_size: 20,
            total_pages: 0,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            file_name: "alex.pdf",
            status: "parsed",
            candidate_id: "cand-1",
            warnings: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            resume_id: "res-1",
            file_name: "alex.pdf",
            mime_type: "application/pdf",
            signed_url: "https://example.supabase.co/signed/res-1",
            expires_in: 300,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            deleted: true,
            resume_id: "res-1",
            organization_id: "org-1",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    vi.stubGlobal("fetch", fetchMock);

    const listed = await listResumes({
      parseStatus: "failed",
      search: "alex",
      page: 2,
      pageSize: 10,
      organizationId: "org-1",
      accessToken: "jwt-token",
    });
    expect(listed.items).toEqual([]);
    expect(fetchMock.mock.calls[0][0]).toContain(
      "/api/v1/resumes?parse_status=failed&search=alex&page=2&page_size=10"
    );

    const retried = await retryResume("res-1", "org-1", "jwt-token");
    expect(retried.status).toBe("parsed");
    expect(fetchMock.mock.calls[1][0]).toContain("/api/v1/resumes/res-1/retry");
    expect(fetchMock.mock.calls[1][1]?.method).toBe("POST");

    const signed = await getResumeSignedUrl("res-1", "org-1", 300, "jwt-token");
    expect(signed.signed_url).toContain("signed/res-1");
    expect(fetchMock.mock.calls[2][0]).toContain(
      "/api/v1/resumes/res-1/signed-url?expires_in=300"
    );

    const deleted = await deleteResume("res-1", "org-1", "jwt-token");
    expect(deleted.deleted).toBe(true);
    expect(fetchMock.mock.calls[3][1]?.method).toBe("DELETE");
  });
});
