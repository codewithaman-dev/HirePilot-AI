import { ImageResponse } from "next/og";

export const alt = "HirePilot AI — Enterprise Recruitment & Talent Operations";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#101828",
          padding: "72px",
          color: "#FFFFFF",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
          }}
        >
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "10px",
              backgroundColor: "#635BFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" />
              <path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" />
              <path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" />
            </svg>
          </div>
          <span
            style={{
              fontSize: "28px",
              fontWeight: 600,
              letterSpacing: "-0.02em",
            }}
          >
            HirePilot AI
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <div
            style={{
              fontSize: "54px",
              fontWeight: 600,
              lineHeight: 1.12,
              letterSpacing: "-0.03em",
              maxWidth: "960px",
            }}
          >
            Structured hiring workflows with explainable AI and human sign-off
          </div>
          <div
            style={{
              fontSize: "24px",
              color: "#CBD5E1",
              maxWidth: "860px",
              lineHeight: 1.4,
            }}
          >
            Resume parsing · Weighted rubric matching · pgvector RAG · Approval
            gates · Audit logs
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "12px",
            fontSize: "18px",
            color: "#14B8A6",
          }}
        >
          <span>Tenant-isolated PostgreSQL RLS</span>
          <span style={{ color: "#475467" }}>·</span>
          <span>5-Role RBAC</span>
          <span style={{ color: "#475467" }}>·</span>
          <span>Human-in-the-loop governance</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
