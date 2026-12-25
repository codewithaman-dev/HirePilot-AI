import { describe, expect, it } from "vitest";

import {
  describeCalendarStatus,
  googleCalendarConnectResponseSchema,
  googleCalendarStatusSchema,
} from "@/lib/integrations-api";

describe("Phase 12 Google Calendar OAuth integration", () => {
  it("validates status payload without secret fields", () => {
    const parsed = googleCalendarStatusSchema.parse({
      configured: true,
      connected: true,
      status: "active",
      fallback_mode: "oauth",
      calendar_email: "ops@acme.com",
      calendar_id: "primary",
      scopes: ["https://www.googleapis.com/auth/calendar.events"],
      can_manage: true,
    });
    expect(parsed.connected).toBe(true);
    expect(describeCalendarStatus(parsed).label).toBe("Connected");
  });

  it("surfaces reconnect warning when token refresh failed", () => {
    const parsed = googleCalendarStatusSchema.parse({
      configured: true,
      connected: false,
      status: "error",
      fallback_mode: "mock",
      last_error: "Token expired or revoked; please reconnect Google Calendar.",
      can_manage: true,
    });
    const desc = describeCalendarStatus(parsed);
    expect(desc.label).toBe("Reconnect required");
    expect(desc.tone).toBe("warning");
    expect(desc.summary).toContain("expired or revoked");
  });

  it("validates authorization URL response", () => {
    const res = googleCalendarConnectResponseSchema.parse({
      authorization_url:
        "https://accounts.google.com/o/oauth2/v2/auth?client_id=abc",
      expires_in_seconds: 600,
    });
    expect(res.expires_in_seconds).toBe(600);
  });
});
