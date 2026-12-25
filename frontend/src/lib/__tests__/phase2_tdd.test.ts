import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockExchangeCodeForSession = vi.fn();
const mockVerifyOtp = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: {
      exchangeCodeForSession: mockExchangeCodeForSession,
      verifyOtp: mockVerifyOtp,
    },
  })),
}));

import { GET as authCallbackGet } from "@/app/auth/callback/route";
import { resolveSafeRedirectPath } from "@/lib/auth-redirect";
import { aggregateActivitySeries } from "@/components/dashboard/dashboard-utils";

describe("Phase 2 TDD security & UI fixes", () => {
  beforeEach(() => {
    mockExchangeCodeForSession.mockReset();
    mockVerifyOtp.mockReset();
  });

  it("blocks control characters and callback loops in resolveSafeRedirectPath", () => {
    expect(resolveSafeRedirectPath("/\t/evil.com", "/")).toBe("/");
    expect(resolveSafeRedirectPath("/reset-password\nLocation: evil", "/")).toBe("/");
    expect(resolveSafeRedirectPath("/auth/callback?next=/", "/")).toBe("/");
    expect(resolveSafeRedirectPath("/settings?tab=team", "/")).toBe("/settings?tab=team");
  });

  it("handles token_hash + type=recovery OTP verification in /auth/callback", async () => {
    mockVerifyOtp.mockResolvedValueOnce({ error: null });

    const req = new NextRequest(
      "http://localhost:3000/auth/callback?token_hash=hash-123&type=recovery"
    );
    const res = await authCallbackGet(req);

    expect(mockVerifyOtp).toHaveBeenCalledWith({
      type: "recovery",
      token_hash: "hash-123",
    });
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/reset-password");
  });

  it("preserves type=recovery on callback error redirect", async () => {
    mockVerifyOtp.mockResolvedValueOnce({ error: { message: "expired" } });

    const req = new NextRequest(
      "http://localhost:3000/auth/callback?token_hash=bad&type=recovery"
    );
    const res = await authCallbackGet(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/login?error=auth_callback_failed&flow=recovery"
    );
  });

  it("aggregates full 30d/90d activitySeries instead of truncating to 14 days", () => {
    const thirtyDays = Array.from({ length: 30 }, (_, idx) => ({
      date: `2026-11-${String(idx + 1).padStart(2, "0")}`,
      candidates: idx === 0 ? 5 : 0,
      matches: 0,
      agent_runs: 0,
    }));

    const bars30 = aggregateActivitySeries(thirtyDays);
    expect(bars30.length).toBe(30);
    expect(bars30.reduce((sum, b) => sum + b.total, 0)).toBe(5);

    const ninetyDays = Array.from({ length: 90 }, (_, idx) => ({
      date: `2026-${String(Math.floor(idx / 28) + 9).padStart(2, "0")}-${String((idx % 28) + 1).padStart(2, "0")}`,
      candidates: idx === 0 ? 3 : 1,
      matches: 0,
      agent_runs: 0,
    }));

    const bars90 = aggregateActivitySeries(ninetyDays);
    expect(bars90.length).toBeLessThanOrEqual(18);
    expect(bars90.reduce((sum, b) => sum + b.total, 0)).toBe(92);
  });
});
