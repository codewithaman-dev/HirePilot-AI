export interface BlogSection {
  heading: string;
  paragraphs: readonly string[];
  bullets?: readonly string[];
}

export interface BlogPost {
  slug: string;
  title: string;
  seoTitle: string;
  description: string;
  category: string;
  author: "HirePilot AI Engineering";
  publishedAt: string;
  readingTimeMinutes: number;
  sections: readonly BlogSection[];
}

export const BLOG_POSTS: readonly BlogPost[] = [
  {
    slug: "explainable-ai-candidate-matching",
    title:
      "Why weighted scoring and missing-requirement lists beat black-box candidate rankings",
    seoTitle: "Explainable AI Candidate Matching",
    description:
      "How HirePilot AI structures job rubrics, snapshots scoring weights, and surfaces evidence and skill gaps alongside every candidate-job match.",
    category: "Matching & Fairness",
    author: "HirePilot AI Engineering",
    publishedAt: "2026-12-20",
    readingTimeMinutes: 5,
    sections: [
      {
        heading: "The problem with opaque match scores",
        paragraphs: [
          "A single percentage next to a candidate's name gives a recruiter almost nothing to defend during a hiring debrief. When a model cannot explain why one applicant scored higher than another—or which mandatory criteria were absent—teams either rubber-stamp unreliable rankings or stop trusting the tool altogether.",
          "In HirePilot AI, candidate matching separates deterministic structure from language synthesis so reviewers can inspect every input that contributed to a score.",
        ],
      },
      {
        heading: "Snapshotted rubrics and explicit weights",
        paragraphs: [
          "Every job requisition stores structured required skills, preferred skills, minimum experience, and configurable scoring weights across six criteria: required skills, relevant experience, project evidence, education, preferred skills, and semantic similarity.",
          "When a match run executes, the system persists a snapshot of the exact weights used in candidate_job_matches alongside the scoring version. Re-running a job after editing its weights produces a reproducible, auditable comparison rather than silently rewriting history.",
        ],
        bullets: [
          "Required skills matched and missing required skills are stored explicitly as arrays.",
          "Strengths, gaps, and limitations are persisted beside the numeric overall_score.",
          "Matches export cleanly as CSV or JSON attachments for hiring committees.",
        ],
      },
      {
        heading: "Excluding protected attributes by schema design",
        paragraphs: [
          "Fairness starts at data modeling rather than post-hoc prompts. HirePilot AI's candidates table and extraction schemas intentionally exclude protected personal attributes from both storage and rubric computation.",
          "Before untrusted resume text reaches Gemini for structured parsing, it is stripped of control characters, scanned across six prompt-injection categories, and wrapped inside boundary delimiter tags so adversarial text cannot force inflated scores.",
        ],
      },
    ],
  },
  {
    slug: "grounded-rag-candidate-search",
    title:
      "Grounded RAG candidate search: pgvector retrieval with verbatim citations and honest misses",
    seoTitle: "Grounded RAG Candidate Search",
    description:
      "Inside HirePilot AI's tenant-isolated 768-dimension pgvector retrieval pipeline, citation tracking, and insufficient-evidence handling.",
    category: "RAG & Retrieval",
    author: "HirePilot AI Engineering",
    publishedAt: "2026-12-22",
    readingTimeMinutes: 6,
    sections: [
      {
        heading: "Why keyword filters miss strong resumes",
        paragraphs: [
          "Strict substring matching works for explicit certifications, but it struggles when candidates describe equivalent experience with different phrasing. At the same time, ungrounded LLM summaries risk inventing skills that never appeared on the source PDF or DOCX.",
          "HirePilot AI combines structured PostgreSQL filtering with pgvector cosine similarity over chunked resume text so semantic queries stay tethered to real passages.",
        ],
      },
      {
        heading: "Tenant-isolated 768-dimension retrieval",
        paragraphs: [
          "Uploaded resumes are chunked, hashed, and embedded using gemini-embedding-001 (768 dimensions by default) into public.resume_chunks with an HNSW cosine index. Retrieval runs through the match_resume_chunks RPC, which strictly filters by p_organization_id and verifies organization membership.",
        ],
        bullets: [
          "Optional filters narrow searches by candidate_id, resume_id, skill tokens, and minimum similarity threshold.",
          "Each returned chunk carries candidate_name, candidate_title, resume_file_name, and similarity score.",
          "Assistant conversations and messages enforce owning-user isolation in addition to tenant membership.",
        ],
      },
      {
        heading: "Designing for honest no-result answers",
        paragraphs: [
          "A recruiting assistant that hallucinates a match when the talent pool lacks a skill wastes recruiter hours and erodes trust. HirePilot AI's grounded Q&A pipeline tracks retrieved_chunks_count and explicit evidence_status values (grounded, partial, insufficient_evidence, error).",
          "When similarity falls below the configured threshold, the assistant says so clearly instead of fabricating credentials—a behavior verified continuously by our evaluation suite in evaluation/phase5_rag_eval.py.",
        ],
      },
    ],
  },
  {
    slug: "human-in-the-loop-hiring-approvals",
    title:
      "Designing human-in-the-loop approval checkpoints and audit logs for recruiting AI agents",
    seoTitle: "Human-in-the-Loop AI Hiring Approvals",
    description:
      "How HirePilot AI keeps consequential actions behind explicit approval queues, payload hashes, RBAC checks, and immutable audit trails.",
    category: "AI Governance",
    author: "HirePilot AI Engineering",
    publishedAt: "2026-12-24",
    readingTimeMinutes: 5,
    sections: [
      {
        heading: "Read freely, pause before acting",
        paragraphs: [
          "Searching resumes or summarizing rubric evidence is low-risk and reversible. Scheduling an interview on an external calendar or sending an outbound candidate notification is not. Treating both categories identically invites costly mistakes.",
          "HirePilot AI's LangGraph recruitment agent enforces explicit approval gates on registered tools: read and analysis tools execute immediately within the caller's RBAC permissions, while consequential action proposals pause and emit a pending approval request.",
        ],
      },
      {
        heading: "Anatomy of an approval checkpoint",
        paragraphs: [
          "Each row in public.approval_requests captures the action_type, target entity, rationale, proposed window, expiration timestamp, and a payload_hash linking what was reviewed to what actually executes.",
        ],
        bullets: [
          "Explicit lifecycle states: pending, approved, rejected, executed, cancelled, expired, and failed.",
          "Review decisions require the approvals:review permission enforced server-side in FastAPI.",
          "Interview scheduling runs conflict overlap detection before confirming calendar slots.",
        ],
      },
      {
        heading: "Immutable audit trails for every decision",
        paragraphs: [
          "Organization audit_logs are strictly read-only for authenticated members under PostgreSQL Row Level Security; inserts occur exclusively through backend service_role paths. Combined with platform_audit_logs in the Super Admin console and redacted agent_tool_logs, teams can trace who approved an action, when it ran, and which tools participated.",
          "Governance does not slow hiring down when the review surface shows the right evidence inline—it simply keeps accountability with people.",
        ],
      },
    ],
  },
] as const;

export function getAllBlogSlugs(): string[] {
  return BLOG_POSTS.map((post) => post.slug);
}

export function getBlogPostBySlug(slug: string): BlogPost | undefined {
  return BLOG_POSTS.find((post) => post.slug === slug);
}
