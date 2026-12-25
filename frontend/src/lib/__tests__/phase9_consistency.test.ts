import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { ApiError, buildApiErrorFromPayload } from "@/lib/api";
import { EVALUATION_SUITE_NAMES } from "@/lib/evaluations-api";
import { APP_NAV_ITEMS, getNavItemForPath } from "@/lib/navigation";
import { citationSourceSchema } from "@/lib/phase5-types";
import {
  APPROVAL_STATUSES,
  INTERVIEW_STATUSES,
  INTERVIEW_TYPES,
} from "@/lib/phase6-types";

describe("Phase 9 navigation & route integrity", () => {
  it("contains all 10 unique app navigation items pointing to real page.tsx files", () => {
    expect(APP_NAV_ITEMS).toHaveLength(10);

    const ids = new Set<string>();
    const hrefs = new Set<string>();
    const labels = new Set<string>();
    const appDir = path.resolve(process.cwd(), "src", "app");

    for (const item of APP_NAV_ITEMS) {
      expect(ids.has(item.id)).toBe(false);
      expect(hrefs.has(item.href)).toBe(false);
      expect(labels.has(item.label)).toBe(false);
      ids.add(item.id);
      hrefs.add(item.href);
      labels.add(item.label);

      const pageFile =
        item.href === "/"
          ? path.join(appDir, "page.tsx")
          : path.join(appDir, item.href.replace(/^\//, ""), "page.tsx");
      expect(existsSync(pageFile)).toBe(true);
    }
  });

  it("resolves every route including nested /candidates/[id]", () => {
    for (const item of APP_NAV_ITEMS) {
      expect(getNavItemForPath(item.href).id).toBe(item.id);
    }
    expect(getNavItemForPath("/candidates/abc-123").id).toBe("candidates");
    expect(getNavItemForPath("/evaluations/run-1").id).toBe("evaluations");
  });
});

describe("Phase 9 shared ApiError & enum parity", () => {
  it("handles string, structured error envelope, and object {message, conflicts} details", () => {
    const strErr = buildApiErrorFromPayload(
      { detail: "Forbidden resource" },
      403,
      "req-1"
    );
    expect(strErr).toBeInstanceOf(ApiError);
    expect(strErr.status).toBe(403);
    expect(strErr.message).toBe("Forbidden resource");
    expect(strErr.requestId).toBe("req-1");

    const conflictErr = buildApiErrorFromPayload(
      {
        detail: {
          message: "Interview overlaps an existing slot.",
          conflicts: [{ id: "iv-1" }],
        },
      },
      409,
      "req-2"
    );
    expect(conflictErr.status).toBe(409);
    expect(conflictErr.message).toBe("Interview overlaps an existing slot.");
    expect(conflictErr.details).toEqual({
      message: "Interview overlaps an existing slot.",
      conflicts: [{ id: "iv-1" }],
    });

    const envErr = buildApiErrorFromPayload(
      {
        error: {
          code: "rate_limit_exceeded",
          message: "Too many requests",
          request_id: "req-3",
        },
      },
      429
    );
    expect(envErr.code).toBe("rate_limit_exceeded");
    expect(envErr.message).toBe("Too many requests");
    expect(envErr.requestId).toBe("req-3");
  });

  it("matches backend approval, interview, and evaluation enums", () => {
    expect(APPROVAL_STATUSES).toEqual([
      "pending",
      "approved",
      "rejected",
      "executed",
      "cancelled",
      "expired",
      "failed",
    ]);
    expect(INTERVIEW_STATUSES).toEqual([
      "scheduled",
      "completed",
      "cancelled",
      "rescheduled",
      "no_show",
    ]);
    expect(INTERVIEW_TYPES).toEqual([
      "video",
      "phone",
      "technical",
      "panel",
      "onsite",
    ]);
    expect(EVALUATION_SUITE_NAMES).toEqual([
      "phase8_full_suite",
      "safety_and_governance_baseline",
    ]);
  });

  it("maps backend citation_index cleanly to citation_number", () => {
    const parsed = citationSourceSchema.parse({
      citation_index: 3,
      chunk_text: "Built FastAPI services.",
      similarity: 0.88,
    });
    expect(parsed.citation_number).toBe(3);
  });
});
