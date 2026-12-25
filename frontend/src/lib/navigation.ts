import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  Users,
  FileText,
  Briefcase,
  Sparkles,
  Bot,
  CalendarClock,
  ShieldCheck,
  BarChart3,
  Settings,
} from "lucide-react";

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  subtitle: string;
  keywords: string[];
}

export const APP_NAV_ITEMS: readonly NavItem[] = [
  {
    id: "overview",
    label: "Overview",
    href: "/dashboard",
    icon: LayoutDashboard,
    subtitle: "Workspace metrics, pending approvals, and recent AI audit activity",
    keywords: ["dashboard", "kpi", "metrics", "home", "activity"],
  },
  {
    id: "candidates",
    label: "Candidates",
    href: "/candidates",
    icon: Users,
    subtitle: "Tenant-isolated candidate profiles and structured talent records",
    keywords: ["talent", "applicants", "profiles", "people"],
  },
  {
    id: "resumes",
    label: "Resume Library",
    href: "/resumes",
    icon: FileText,
    subtitle: "Sandboxed resume ingestion, parsing, and vector chunk indexing",
    keywords: ["cv", "documents", "pdf", "docx", "uploads"],
  },
  {
    id: "jobs",
    label: "Job Descriptions",
    href: "/jobs",
    icon: Briefcase,
    subtitle: "Open roles, structured requirements, and scoring rubrics",
    keywords: ["roles", "openings", "requisitions", "rubrics"],
  },
  {
    id: "matching",
    label: "AI Matching",
    href: "/matching",
    icon: Sparkles,
    subtitle: "Evidence-cited rubric scoring and semantic candidate retrieval",
    keywords: ["ranking", "scores", "rubric", "fit", "rag"],
  },
  {
    id: "assistant",
    label: "AI Assistant",
    href: "/assistant",
    icon: Bot,
    subtitle: "Audited recruiting copilot with human-in-the-loop action proposals",
    keywords: ["copilot", "chat", "agent", "langgraph"],
  },
  {
    id: "interviews",
    label: "Interview Management",
    href: "/interviews",
    icon: CalendarClock,
    subtitle: "Interview scheduling, panel coordination, and calendar workflows",
    keywords: ["schedule", "calendar", "slots", "meetings"],
  },
  {
    id: "approvals",
    label: "Approvals",
    href: "/approvals",
    icon: ShieldCheck,
    subtitle: "Human-in-the-loop review queue for consequential AI actions",
    keywords: ["review", "hitl", "governance", "sign-off"],
  },
  {
    id: "evaluations",
    label: "Evaluations",
    href: "/evaluations",
    icon: BarChart3,
    subtitle: "Model quality benchmarks, regression suites, and pass rates",
    keywords: ["evals", "benchmarks", "quality", "metrics"],
  },
  {
    id: "settings",
    label: "Settings",
    href: "/settings",
    icon: Settings,
    subtitle: "Workspace profile, AI safety governance, and service readiness",
    keywords: ["workspace", "tenant", "health", "safety", "policy"],
  },
] as const;

export function getNavItemForPath(pathname: string): NavItem {
  if (pathname === "/dashboard" || pathname === "/") {
    return APP_NAV_ITEMS[0];
  }
  const match = APP_NAV_ITEMS.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );
  return match ?? APP_NAV_ITEMS[0];
}
