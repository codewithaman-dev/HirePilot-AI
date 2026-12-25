export interface NavLinkItem {
  label: string;
  href: string;
}

export interface FooterLinkGroup {
  heading: string;
  links: readonly NavLinkItem[];
}

export interface FeatureItem {
  id: string;
  title: string;
  summary: string;
  details: readonly string[];
  routeHint: string;
}

export interface WorkflowStep {
  step: string;
  title: string;
  description: string;
}

export interface SolutionItem {
  id: string;
  audience: string;
  headline: string;
  summary: string;
  capabilities: readonly string[];
}

export interface SecurityControl {
  id: string;
  title: string;
  summary: string;
  verification: string;
}

export interface PricingPlan {
  id: string;
  name: string;
  audience: string;
  priceLabel: string;
  isIllustrative: true;
  summary: string;
  features: readonly string[];
  ctaLabel: string;
  ctaHref: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface LegalSection {
  id: string;
  heading: string;
  paragraphs: readonly string[];
}

export const MARKETING_NAV_LINKS: readonly NavLinkItem[] = [
  { label: "Features", href: "/features" },
  { label: "Solutions", href: "/solutions" },
  { label: "Security", href: "/security" },
  { label: "Pricing", href: "/pricing" },
  { label: "FAQ", href: "/faq" },
] as const;

export const MARKETING_FOOTER_LINKS: readonly FooterLinkGroup[] = [
  {
    heading: "Product",
    links: [
      { label: "Features", href: "/features" },
      { label: "Solutions", href: "/solutions" },
      { label: "Pricing", href: "/pricing" },
      { label: "FAQ", href: "/faq" },
    ],
  },
  {
    heading: "Trust",
    links: [
      { label: "Security", href: "/security" },
      { label: "Privacy", href: "/privacy" },
      { label: "Terms", href: "/terms" },
    ],
  },
  {
    heading: "Company",
    links: [
      { label: "About", href: "/about" },
      { label: "Blog", href: "/blog" },
      { label: "Contact", href: "/contact" },
      { label: "Sign in", href: "/login" },
      { label: "Create workspace", href: "/signup" },
    ],
  },
] as const;

export const HERO_CONTENT = {
  eyebrow: "Multi-tenant recruitment operations",
  headline: "Structured hiring workflows with explainable AI and human sign-off",
  subheadline:
    "Parse resumes, score candidates against job rubrics with verbatim citations, search your talent pool with pgvector RAG, and require explicit approvals before consequential actions run.",
  primaryCta: { label: "Create workspace", href: "/signup" },
  secondaryCta: { label: "Sign in", href: "/login" },
  highlights: [
    "Tenant-isolated PostgreSQL with Row Level Security",
    "Evidence-cited candidate matching & rubric weights",
    "Human-in-the-loop approval queue & audit trail",
  ],
} as const;

export const WORKFLOW_STEPS: readonly WorkflowStep[] = [
  {
    step: "01",
    title: "Ingest & parse resumes",
    description:
      "Upload PDF or DOCX files into private storage. HirePilot validates signatures, extracts structured skills and work history via Gemini, and flags prompt-injection attempts.",
  },
  {
    step: "02",
    title: "Analyze jobs & score fit",
    description:
      "Turn job descriptions into structured requirements and adjustable scoring weights. Generate deterministic matches showing matched skills, gaps, and supporting evidence.",
  },
  {
    step: "03",
    title: "Search & ask with grounded RAG",
    description:
      "Query resume chunks with 768-dimension pgvector similarity search and run the LangGraph recruiter assistant with cited sources streamed over SSE.",
  },
  {
    step: "04",
    title: "Approve, schedule & audit",
    description:
      "Route consequential actions through the approval queue, check interview conflicts (with optional Google Calendar OAuth), and review immutable audit logs and eval metrics.",
  },
] as const;

export const FEATURES_CATALOG: readonly FeatureItem[] = [
  {
    id: "resume-parsing",
    title: "AI Resume Parsing",
    summary:
      "Structured PDF and DOCX extraction backed by Gemini with field-level confidence metadata and retry controls.",
    details: [
      "Private per-organization storage with short-lived signed preview URLs",
      "MIME, extension, magic-byte, and file-size validation (default 10 MB limit)",
      "Prompt-injection scanning that isolates untrusted resume text before LLM calls",
    ],
    routeHint: "/resumes",
  },
  {
    id: "candidate-matching",
    title: "Intelligent Candidate Matching",
    summary:
      "Weighted rubric scoring that compares candidates to open jobs and explains every score with evidence and gaps.",
    details: [
      "Editable scoring weights snapshotted per match run for reproducibility",
      "Required skills matched, missing requirements, strengths, and limitations",
      "Idempotent re-runs with CSV and JSON export attachments",
    ],
    routeHint: "/matching",
  },
  {
    id: "rag-search",
    title: "RAG-Powered Candidate Search",
    summary:
      "Semantic vector search over indexed resume chunks using pgvector HNSW cosine similarity inside each tenant boundary.",
    details: [
      "Batch or single-resume indexing into 768-dimension embeddings",
      "Skill, candidate, resume, and minimum-similarity filters",
      "Honest no-result handling when retrieved evidence is insufficient",
    ],
    routeHint: "/assistant",
  },
  {
    id: "ai-assistant",
    title: "AI Recruiter Assistant",
    summary:
      "LangGraph multi-tool recruiting copilot with owner-isolated conversations, source citations, and SSE streaming.",
    details: [
      "Registered recruitment tools with explicit approval gates",
      "Streaming tool-activity timeline and inline citation panel",
      "Conversation history isolated by both organization and owning user",
    ],
    routeHint: "/assistant",
  },
  {
    id: "interview-scheduling",
    title: "Interview Scheduling",
    summary:
      "Coordinate interview slots with overlap conflict checks and optional per-organization Google Calendar OAuth 2.0.",
    details: [
      "Timezone-aware scheduling windows and status tracking",
      "Conflict detection endpoint before confirming or rescheduling slots",
      "Encrypted OAuth tokens stored in service-role-only tables when configured",
    ],
    routeHint: "/interviews",
  },
  {
    id: "approvals-audit",
    title: "Human-in-the-Loop Approvals & Audit Logs",
    summary:
      "Keep recruiters and hiring managers in control with review queues and immutable organization-scoped audit trails.",
    details: [
      "Pending, approved, rejected, executed, cancelled, expired, and failed states",
      "Decision notes, payload hashing, and reviewer RBAC enforcement",
      "Searchable audit trail recording auth, agent runs, and state mutations",
    ],
    routeHint: "/approvals",
  },
  {
    id: "evaluations",
    title: "AI Evaluations & Observability",
    summary:
      "Track evaluation suite pass rates, retrieval quality, latency, token usage, and redacted agent execution logs.",
    details: [
      "Deterministic evaluation runner storing per-case inputs and outcomes",
      "Aggregated category scores and trend summaries per organization",
      "Redacted agent run and tool log observability for QA reviews",
    ],
    routeHint: "/evaluations",
  },
  {
    id: "workspace-rbac",
    title: "Role-Based Workspace & Admin Console",
    summary:
      "Five organization roles plus a separate Super Admin console for platform health, user status, and audit review.",
    details: [
      "Owner, admin, recruiter, hiring manager, and viewer RBAC matrix",
      "Organization settings, team membership management, and integration status",
      "Platform Super Admin console with non-secret settings and cross-org logs",
    ],
    routeHint: "/settings",
  },
] as const;

export const SOLUTIONS_LIST: readonly SolutionItem[] = [
  {
    id: "in-house-recruiting",
    audience: "In-house recruiting teams",
    headline: "Move from raw resumes to structured shortlists without losing evidence",
    summary:
      "Centralize candidate profiles, run weighted rubric matching per open requisition, and export reviewed shortlists for hiring committees.",
    capabilities: [
      "Batch PDF and DOCX ingestion with extraction retry workflows",
      "Side-by-side candidate comparison with matched and missing skills",
      "Grounded RAG search across your organization's resume library",
    ],
  },
  {
    id: "hiring-managers",
    audience: "Hiring managers & reviewers",
    headline: "Review AI recommendations with clear rationale before actions execute",
    summary:
      "Give reviewers scoped read and approval permissions so consequential scheduling or outbound proposals stay behind explicit human sign-off.",
    capabilities: [
      "Approval queue displaying rationale, target entity, and review history",
      "Role-scoped permissions keeping job editing and deletions restricted",
      "Calendar conflict checks before interviews are confirmed",
    ],
  },
  {
    id: "platform-operations",
    audience: "Talent operations & platform admins",
    headline: "Operate multi-tenant AI workflows with measurable quality and auditability",
    summary:
      "Monitor evaluation runs, latency, token usage, and redacted tool logs across organizations while maintaining strict tenant separation.",
    capabilities: [
      "21 PostgreSQL tables with Row Level Security enforced",
      "Deterministic evaluation suites for regression tracking",
      "Super Admin console for organization status, users, and platform audit logs",
    ],
  },
] as const;

export const SECURITY_CONTROLS: readonly SecurityControl[] = [
  {
    id: "tenant-rls",
    title: "Tenant isolation across 21 RLS-enabled tables",
    summary:
      "Every public table in the Supabase PostgreSQL schema enables Row Level Security (RLS), scoping reads and writes to verified active organization memberships.",
    verification: "Enforced across migrations 001–010 plus FastAPI org-access guards.",
  },
  {
    id: "jwt-rbac",
    title: "JWT verification & 5-role RBAC",
    summary:
      "API requests verify Supabase Bearer JWTs (HS256 or JWKS asymmetric keys with pinned algorithms) and enforce a canonical resource:action RBAC matrix across owner, admin, recruiter, hiring_manager, and viewer.",
    verification: "Implemented in backend/app/core/security.py and permissions.py.",
  },
  {
    id: "private-storage",
    title: "Private resume storage & signed URLs",
    summary:
      "Uploaded resumes are stored in a non-public bucket under organization-prefixed paths, validated for extension, MIME type, and file signature, and previewed only via short-lived signed URLs.",
    verification: "Storage RLS policies in migration 004_phase3_resume_parsing.sql.",
  },
  {
    id: "prompt-defense",
    title: "Prompt-injection sandboxing",
    summary:
      "Untrusted resume text is stripped of control characters and delimiter tags, scanned across six injection pattern categories, and wrapped in boundary tags before reaching Gemini.",
    verification: "Flags are persisted on resume records for reviewer visibility.",
  },
  {
    id: "oauth-encryption",
    title: "Encrypted OAuth tokens (service-role only)",
    summary:
      "Google Calendar OAuth 2.0 uses single-use CSRF state hashes and stores encrypted access and refresh tokens in database tables revoked from anon and authenticated roles.",
    verification: "Migration 010_phase12_google_calendar_oauth.sql.",
  },
  {
    id: "audit-hitl",
    title: "Immutable audit trail & human approval gates",
    summary:
      "Organization audit logs are read-only for authenticated members and written exclusively by server-side service paths. Sensitive AI proposals pause in the approval queue until reviewed.",
    verification: "Backed by audit_logs, platform_audit_logs, and approval_requests.",
  },
] as const;

export const PRICING_NOTICE =
  "Automated billing is not active yet. The tiers below are illustrative proposed structures for planning conversations only.";

export const PRICING_PLANS: readonly PricingPlan[] = [
  {
    id: "starter",
    name: "Starter",
    audience: "Small recruiting teams evaluating structured AI screening",
    priceLabel: "Proposed — TBD",
    isIllustrative: true,
    summary:
      "Core resume parsing, job analysis, rubric matching, and approval workflows for a single workspace.",
    features: [
      "Single organization workspace with RBAC roles",
      "PDF/DOCX parsing and weighted candidate matching",
      "Human-in-the-loop approval queue and audit log view",
    ],
    ctaLabel: "Request early access",
    ctaHref: "/contact",
  },
  {
    id: "growth",
    name: "Growth",
    audience: "Scaling hiring teams coordinating multiple recruiters and reviewers",
    priceLabel: "Proposed — TBD",
    isIllustrative: true,
    summary:
      "Full RAG semantic search, LangGraph assistant streaming, scheduling workflows, and quality evaluations.",
    features: [
      "pgvector semantic search and grounded AI assistant",
      "Interview scheduling with optional Google Calendar OAuth",
      "Deterministic evaluation suites and observability charts",
    ],
    ctaLabel: "Talk to us",
    ctaHref: "/contact",
  },
  {
    id: "enterprise",
    name: "Enterprise",
    audience: "Multi-org operations needing custom deployment and governance review",
    priceLabel: "Contact sales",
    isIllustrative: true,
    summary:
      "Dedicated environment guidance, custom retention/security review, and platform-level administrative controls.",
    features: [
      "Custom deployment and Supabase isolation review",
      "Super Admin console and merged platform audit visibility",
      "Security questionnaire and onboarding support",
    ],
    ctaLabel: "Contact sales",
    ctaHref: "/contact",
  },
] as const;

export const ABOUT_CONTENT = {
  headline: "Built for recruiting teams that need evidence, not black-box scores",
  lead: "HirePilot AI is designed around a straightforward rule: AI should organize resumes, surface citations, and draft workflows—while humans keep authority over hiring decisions and external actions.",
  principles: [
    {
      title: "Grounded in verbatim evidence",
      description:
        "Matching results and assistant answers tie back to specific candidate fields and indexed resume chunks rather than unsupported summaries.",
    },
    {
      title: "Tenant boundaries by default",
      description:
        "Every workspace query, vector search, storage path, and audit entry is scoped to an active organization membership.",
    },
    {
      title: "Protected attributes excluded",
      description:
        "Candidate schemas and scoring pipelines intentionally exclude protected personal attributes from storage and rubric calculation.",
    },
  ],
} as const;

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: "How does HirePilot AI protect candidate data between organizations?",
    answer:
      "Every public PostgreSQL table enables Row Level Security scoped to active organization memberships, resume storage paths are prefixed by organization ID in a private bucket, and FastAPI endpoints validate JWTs and active membership before returning data.",
  },
  {
    question: "Can the AI assistant schedule interviews or send messages automatically?",
    answer:
      "No. Consequential actions proposed by AI workflows pause in the approval queue for explicit human review, decision notes, and RBAC permission checks.",
  },
  {
    question: "Which resume formats are currently supported?",
    answer:
      "The resume library supports PDF and DOCX uploads (default 10 MB cap) with extension, MIME type, and file-signature validation before extraction and structured Gemini parsing.",
  },
  {
    question: "Does HirePilot AI support Google Calendar?",
    answer:
      "Yes, when Google OAuth credentials and a token encryption key are configured by the operator. Tokens are encrypted and stored in service-role-only tables.",
  },
  {
    question: "Are live AI voice or video interviews included?",
    answer:
      "No. HirePilot AI focuses on resume parsing, rubric matching, semantic RAG search, a text-based recruiting copilot, interview scheduling, approvals, and quality evaluations.",
  },
  {
    question: "How is pricing handled today?",
    answer:
      "Self-serve billing is not enabled yet. Any plan tiers shown on the Pricing page are illustrative proposals while commercial terms are finalized.",
  },
] as const;

export const PRIVACY_SECTIONS: readonly LegalSection[] = [
  {
    id: "draft-notice",
    heading: "Draft policy notice",
    paragraphs: [
      "This summary describes how the HirePilot AI application handles data technically. Before commercial launch, your organization's legal counsel should replace this draft with jurisdiction-specific privacy terms and contact details.",
    ],
  },
  {
    id: "data-categories",
    heading: "Data processed by the workspace",
    paragraphs: [
      "The application stores account identity fields (email, name, organization memberships), uploaded resumes (PDF/DOCX), extracted candidate profiles, job descriptions, match scores, interview events, assistant conversations, approval decisions, evaluation records, and audit logs.",
      "Candidate storage and scoring pipelines are designed to exclude protected personal attributes.",
    ],
  },
  {
    id: "storage-isolation",
    heading: "Storage and access isolation",
    paragraphs: [
      "Resume files are stored in a private Supabase Storage bucket and accessed through short-lived signed URLs. Database tables enforce Row Level Security scoped to active organization membership, while assistant conversations are further scoped to the owning user.",
    ],
  },
  {
    id: "external-services",
    heading: "Third-party processors (operator-configured)",
    paragraphs: [
      "Depending on deployment configuration, HirePilot AI integrates with Supabase (authentication, PostgreSQL, storage), Google Gemini (resume parsing, job analysis, embeddings, assistant responses), and optionally Google Calendar OAuth 2.0.",
    ],
  },
] as const;

export const TERMS_SECTIONS: readonly LegalSection[] = [
  {
    id: "draft-notice",
    heading: "Draft terms notice",
    paragraphs: [
      "These draft terms outline operational expectations for using the HirePilot AI platform. Replace with counsel-approved Terms of Service, SLA, and governing-law clauses before public commercial release.",
    ],
  },
  {
    id: "workspace-responsibility",
    heading: "Customer responsibility & human oversight",
    paragraphs: [
      "Organizations are responsible for lawful collection of candidate resumes, role assignments inside their workspace, and reviewing AI-generated scores, citations, and approval proposals before making hiring or scheduling decisions.",
    ],
  },
  {
    id: "acceptable-use",
    heading: "Acceptable use",
    paragraphs: [
      "Users may not attempt to bypass authentication, Row Level Security, file validation, or rate limits, or upload malicious content designed to exploit parsing pipelines.",
    ],
  },
  {
    id: "billing-availability",
    heading: "Pricing & service status",
    paragraphs: [
      "Automated billing and subscription management are not active in the current build. Features labeled illustrative or TBD remain subject to change prior to general availability.",
    ],
  },
] as const;

export const CONTACT_INFO = {
  headline: "Get in touch about HirePilot AI",
  subheadline:
    "Questions about deployment, security review, or workspace onboarding? Direct contact submission is not yet wired to a backend inbox in this build.",
  isEndpointConfigured: false,
  statusNote:
    "Contact email and form submission backend are TBD. Configure a support address and form endpoint before public launch.",
  topics: [
    "Security & architecture review",
    "Self-hosted or managed deployment setup",
    "Early workspace onboarding",
  ],
} as const;
