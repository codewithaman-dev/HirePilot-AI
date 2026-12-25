import { apiRequest } from "@/lib/api";
import {
  approvalDetailResponseSchema,
  approvalListResponseSchema,
  approvalRequestItemSchema,
  type ApprovalActionType,
  type ApprovalListResponse,
  type ApprovalRequestItem,
  type ApprovalStatus,
} from "@/lib/phase6-types";

export interface AuthScopeOptions {
  organizationId?: string;
  accessToken?: string;
  signal?: AbortSignal;
}

export const COMMON_TIMEZONES = [
  { value: "UTC", label: "UTC" },
  { value: "Asia/Kolkata", label: "Asia/Kolkata (IST)" },
  { value: "America/New_York", label: "America/New_York (ET)" },
  { value: "America/Chicago", label: "America/Chicago (CT)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles (PT)" },
  { value: "Europe/London", label: "Europe/London (GMT/BST)" },
  { value: "Europe/Berlin", label: "Europe/Berlin (CET/CEST)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (SGT)" },
  { value: "Asia/Tokyo", label: "Asia/Tokyo (JST)" },
  { value: "Australia/Sydney", label: "Australia/Sydney (AEST/AEDT)" },
] as const;

export const phase6QueryKeys = {
  approvals: (orgId: string | undefined, status: string) =>
    ["approvals", orgId ?? "none", status] as const,
  approvalDetail: (orgId: string | undefined, approvalId: string) =>
    ["approvals", "detail", orgId ?? "none", approvalId] as const,
  interviews: (orgId: string | undefined, status: string) =>
    ["interviews", orgId ?? "none", status] as const,
  evaluationRuns: (orgId: string | undefined) =>
    ["evaluations", "runs", orgId ?? "none"] as const,
  evaluationRunDetail: (orgId: string | undefined, runId: string) =>
    ["evaluations", "run", orgId ?? "none", runId] as const,
};

export function listApprovals(
  params: { status?: ApprovalStatus | "all"; page?: number; pageSize?: number },
  options: AuthScopeOptions = {}
): Promise<ApprovalListResponse> {
  const qs = new URLSearchParams();
  if (params.status && params.status !== "all") qs.set("status", params.status);
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("page_size", String(params.pageSize));
  const query = qs.toString();
  return apiRequest(query ? `/api/v1/approvals?${query}` : "/api/v1/approvals", {
    schema: approvalListResponseSchema,
    organizationId: options.organizationId,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

export function getApprovalDetail(
  approvalId: string,
  options: AuthScopeOptions = {}
): Promise<ApprovalRequestItem> {
  return apiRequest(`/api/v1/approvals/${encodeURIComponent(approvalId)}`, {
    schema: approvalDetailResponseSchema,
    organizationId: options.organizationId,
    accessToken: options.accessToken,
    signal: options.signal,
  });
}

export function createApproval(
  body: {
    action_type: ApprovalActionType;
    target_entity_type: "candidate" | "job" | "interview";
    target_entity_id: string;
    payload: Record<string, unknown>;
    rationale?: string;
    job_id?: string | null;
    recipient?: string | null;
    proposed_start?: string | null;
    proposed_end?: string | null;
    expires_in_hours?: number;
    timezone?: string;
  },
  options: AuthScopeOptions = {}
): Promise<ApprovalRequestItem> {
  return apiRequest("/api/v1/approvals", {
    method: "POST",
    body,
    schema: approvalRequestItemSchema,
    organizationId: options.organizationId,
    accessToken: options.accessToken,
  });
}

export function decideApproval(
  approvalId: string,
  body: {
    decision: "approved" | "rejected";
    review_notes?: string;
    rejection_reason?: string;
    expected_payload_hash?: string;
    expected_action_type?: string;
  },
  options: AuthScopeOptions = {}
): Promise<ApprovalRequestItem> {
  return apiRequest(
    `/api/v1/approvals/${encodeURIComponent(approvalId)}/decision`,
    {
      method: "POST",
      body,
      schema: approvalRequestItemSchema,
      organizationId: options.organizationId,
      accessToken: options.accessToken,
    }
  );
}

export function cancelApproval(
  approvalId: string,
  options: AuthScopeOptions = {}
): Promise<ApprovalRequestItem> {
  return apiRequest(
    `/api/v1/approvals/${encodeURIComponent(approvalId)}/cancel`,
    {
      method: "POST",
      schema: approvalRequestItemSchema,
      organizationId: options.organizationId,
      accessToken: options.accessToken,
    }
  );
}

export function formatDateInTimezone(
  isoString: string | null | undefined,
  timezone = "UTC"
): string {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: timezone || "UTC",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  }
}

export function getExpiryMeta(
  expiresAt: string | null | undefined,
  status: ApprovalStatus,
  nowMs = Date.now()
): { label: string; isExpired: boolean; isUrgent: boolean } | null {
  if (!expiresAt) return null;
  if (status === "expired") {
    return { label: "Expired", isExpired: true, isUrgent: false };
  }
  if (status !== "pending") return null;

  const target = new Date(expiresAt).getTime();
  if (Number.isNaN(target)) return null;

  const diffMs = target - nowMs;
  if (diffMs <= 0) {
    return { label: "Expired", isExpired: true, isUrgent: true };
  }
  const totalMinutes = Math.ceil(diffMs / 60_000);
  if (totalMinutes < 60) {
    return {
      label: `Expires in ${totalMinutes}m`,
      isExpired: false,
      isUrgent: true,
    };
  }
  const hours = Math.floor(totalMinutes / 60);
  if (hours < 24) {
    return {
      label: `Expires in ${hours}h`,
      isExpired: false,
      isUrgent: hours <= 4,
    };
  }
  const days = Math.ceil(hours / 24);
  return {
    label: `Expires in ${days}d`,
    isExpired: false,
    isUrgent: false,
  };
}

export function getApprovalStatusMeta(status: ApprovalStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case "approved":
      return {
        label: "Approved",
        className: "border-[#14B8A6]/30 bg-[#14B8A6]/10 text-[#0F766E]",
      };
    case "executed":
      return {
        label: "Executed",
        className: "border-[#14B8A6]/30 bg-[#14B8A6]/10 text-[#0F766E]",
      };
    case "rejected":
      return {
        label: "Rejected",
        className: "border-red-200 bg-red-50 text-red-700",
      };
    case "failed":
      return {
        label: "Failed",
        className: "border-red-200 bg-red-50 text-red-700",
      };
    case "expired":
      return {
        label: "Expired",
        className: "border-[#CBD5E1] bg-[#F1F5F9] text-[#475467]",
      };
    case "cancelled":
      return {
        label: "Cancelled",
        className: "border-[#E2E8F0] bg-[#F1F5F9] text-[#475467]",
      };
    case "pending":
    default:
      return {
        label: "Pending review",
        className: "border-amber-200 bg-amber-50 text-amber-800",
      };
  }
}

export function isApprovalDemoOrMock(
  approval: Pick<
    ApprovalRequestItem,
    "is_mock_provider" | "provider" | "execution_result" | "payload"
  >
): boolean {
  if (approval.is_mock_provider === true) return true;
  if (
    approval.provider &&
    (approval.provider.includes("mock") || approval.provider.includes("demo"))
  ) {
    return true;
  }
  const execMock = approval.execution_result?.is_mock;
  const execDemo = approval.execution_result?.is_demo_event;
  if (execMock === true || execDemo === true) return true;
  const payloadMock = approval.payload?.is_mock_provider;
  if (payloadMock === true) return true;
  return false;
}
