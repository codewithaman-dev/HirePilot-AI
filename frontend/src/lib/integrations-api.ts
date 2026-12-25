import { z } from "zod";

import { apiRequest } from "@/lib/api";

export const googleCalendarStatusSchema = z.object({
  configured: z.boolean(),
  connected: z.boolean(),
  status: z.enum(["active", "error", "revoked", "disconnected"]),
  fallback_mode: z.enum(["oauth", "env_token", "mock"]),
  calendar_email: z.string().nullable().optional(),
  calendar_id: z.string().nullable().optional(),
  scopes: z.array(z.string()).default([]),
  token_expires_at: z.string().nullable().optional(),
  connected_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
  last_error: z.string().nullable().optional(),
  can_manage: z.boolean().default(false),
});

export type GoogleCalendarStatus = z.infer<typeof googleCalendarStatusSchema>;

export const googleCalendarConnectResponseSchema = z.object({
  authorization_url: z.string().url(),
  expires_in_seconds: z.number().int().positive(),
});

export const googleCalendarDisconnectResponseSchema = z.object({
  disconnected: z.boolean(),
  message: z.string(),
});

export function describeCalendarStatus(status: GoogleCalendarStatus): {
  label: string;
  tone: "connected" | "warning" | "neutral";
  summary: string;
} {
  if (status.connected && status.status === "active") {
    return {
      label: "Connected",
      tone: "connected",
      summary: status.calendar_email
        ? `Using ${status.calendar_email} with encrypted auto-refreshing OAuth tokens.`
        : "Connected via per-organization OAuth 2.0 with encrypted auto-refreshing tokens.",
    };
  }
  if (status.status === "error" || status.status === "revoked") {
    return {
      label: "Reconnect required",
      tone: "warning",
      summary:
        status.last_error ||
        "Google revoked or expired the stored token. Reconnect to resume live calendar sync.",
    };
  }
  if (!status.configured) {
    return {
      label: status.fallback_mode === "env_token" ? "Dev token fallback" : "Not configured",
      tone: "neutral",
      summary:
        status.fallback_mode === "env_token"
          ? "OAuth client credentials are not set; backend is temporarily using a static dev token."
          : "Server OAuth credentials are not configured yet. Interviews save safely in demo mode.",
    };
  }
  return {
    label: "Not connected",
    tone: "neutral",
    summary:
      "Connect your organization's Google Calendar so approved interviews create real events automatically.",
  };
}

export function getGoogleCalendarStatus(options?: {
  accessToken?: string;
  organizationId?: string;
  signal?: AbortSignal;
}): Promise<GoogleCalendarStatus> {
  return apiRequest("/api/v1/integrations/google-calendar/status", {
    method: "GET",
    schema: googleCalendarStatusSchema,
    accessToken: options?.accessToken,
    organizationId: options?.organizationId,
    signal: options?.signal,
  });
}

export function startGoogleCalendarConnect(options?: {
  accessToken?: string;
  organizationId?: string;
}): Promise<{ authorization_url: string; expires_in_seconds: number }> {
  return apiRequest("/api/v1/integrations/google-calendar/connect", {
    method: "POST",
    schema: googleCalendarConnectResponseSchema,
    accessToken: options?.accessToken,
    organizationId: options?.organizationId,
  });
}

export function disconnectGoogleCalendar(options?: {
  accessToken?: string;
  organizationId?: string;
}): Promise<{ disconnected: boolean; message: string }> {
  return apiRequest("/api/v1/integrations/google-calendar", {
    method: "DELETE",
    schema: googleCalendarDisconnectResponseSchema,
    accessToken: options?.accessToken,
    organizationId: options?.organizationId,
  });
}
