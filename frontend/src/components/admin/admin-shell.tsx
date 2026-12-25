"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  Building2,
  ClipboardList,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useWorkspace } from "@/hooks/use-workspace";
import { cn } from "@/lib/utils";

export interface AdminNavItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
}

export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  { id: "overview", label: "Overview", href: "/admin", icon: LayoutDashboard },
  { id: "users", label: "Users", href: "/admin/users", icon: Users },
  {
    id: "organizations",
    label: "Organizations",
    href: "/admin/organizations",
    icon: Building2,
  },
  {
    id: "ai-monitoring",
    label: "AI monitoring",
    href: "/admin/ai-monitoring",
    icon: Activity,
  },
  {
    id: "agent-logs",
    label: "Agent logs",
    href: "/admin/agent-logs",
    icon: ScrollText,
  },
  {
    id: "audit-logs",
    label: "Audit logs",
    href: "/admin/audit-logs",
    icon: ClipboardList,
  },
  {
    id: "settings",
    label: "System settings",
    href: "/admin/settings",
    icon: Settings,
  },
] as const;

function AdminSidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <div className="dark flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-sidebar-border px-5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-hp-teal/30 bg-hp-teal/15 text-hp-teal">
          <ShieldCheck className="size-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight text-sidebar-foreground">
            HirePilot AI
          </p>
          <span className="inline-flex items-center rounded bg-hp-teal/15 px-1.5 py-0.5 text-xs font-medium text-hp-teal-text">
            Super Admin
          </span>
        </div>
      </div>

      <ScrollArea className="flex-1 px-3 py-4">
        <nav aria-label="Super Admin navigation" className="space-y-1">
          {ADMIN_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/admin"
                ? pathname === "/admin"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.id}
                href={item.href}
                onClick={onNavigate}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "group relative flex h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hp-teal md:h-9",
                  isActive
                    ? "bg-hp-accent/20 text-sidebar-foreground"
                    : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground"
                )}
              >
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-hp-teal"
                  />
                ) : null}
                <Icon
                  className={cn(
                    "size-4 shrink-0 transition-colors",
                    isActive
                      ? "text-hp-teal"
                      : "text-muted-foreground group-hover:text-sidebar-foreground"
                  )}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </ScrollArea>

      <div className="border-t border-sidebar-border p-3">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex h-11 items-center gap-2 rounded-lg px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hp-teal md:h-9"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          Back to workspace
        </Link>
      </div>
    </div>
  );
}

export function AdminShell({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const workspace = useWorkspace();
  const router = useRouter();

  const isLoading = workspace.authLoading || workspace.profileLoading;
  const isSuperAdmin = Boolean(
    workspace.user && workspace.profile?.is_super_admin === true
  );

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-primary-foreground focus:outline-none focus:ring-2 focus:ring-hp-teal"
      >
        Skip to main content
      </a>

      <aside className="dark hidden w-64 shrink-0 border-r border-sidebar-border bg-sidebar lg:block">
        <AdminSidebarContent />
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          className="dark w-[min(88vw,320px)] border-sidebar-border bg-sidebar p-0 text-sidebar-foreground"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Super Admin Navigation</SheetTitle>
            <SheetDescription>
              Platform administration links for HirePilot AI
            </SheetDescription>
          </SheetHeader>
          <AdminSidebarContent onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setMobileOpen(true)}
              aria-label="Open admin navigation"
              className="lg:hidden"
            >
              <Menu className="size-5" aria-hidden="true" />
            </Button>
            <div className="flex min-w-0 items-center gap-2.5">
              <p className="truncate text-sm font-medium text-foreground">
                Platform console
              </p>
              <Badge variant="teal" className="hidden sm:inline-flex">
                Super Admin
              </Badge>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {workspace.user?.email ? (
              <span className="hidden truncate text-xs text-muted-foreground md:inline">
                {workspace.user.email}
              </span>
            ) : null}
            <Button asChild size="sm" variant="outline" className="h-9 text-xs md:h-8">
              <Link href="/dashboard">Workspace</Link>
            </Button>
            {workspace.user ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  void workspace.signOut().then(() => {
                    router.replace("/login");
                    router.refresh();
                  });
                }}
                aria-label="Sign out"
                className="h-9 px-2 text-xs text-muted-foreground hover:text-foreground md:h-8"
              >
                <LogOut className="size-4" aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-7xl space-y-6">
            {isLoading ? (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground"
              >
                <Loader2
                  className="size-4 animate-spin text-hp-accent"
                  aria-hidden="true"
                />
                Verifying Super Admin access
              </div>
            ) : !isSuperAdmin ? (
              <section
                role="region"
                aria-label="Access denied"
                className="mx-auto max-w-lg rounded-xl border border-hp-error/30 bg-card p-8 text-center"
              >
                <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-hp-error-soft text-hp-error-text">
                  <ShieldAlert className="size-6" aria-hidden="true" />
                </div>
                <h1 className="mt-4 text-lg font-semibold text-foreground">
                  Super Admin access required
                </h1>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  This platform console is restricted to verified Super Admin
                  accounts. Contact a platform administrator if you need access.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                  <Button asChild variant="accent" size="sm">
                    <Link href="/dashboard">Return to workspace</Link>
                  </Button>
                  {!workspace.user ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href="/login">Sign in</Link>
                    </Button>
                  ) : null}
                </div>
              </section>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h1 className="text-xl font-semibold tracking-tight text-foreground">
                      {title}
                    </h1>
                    {description ? (
                      <p className="text-sm text-muted-foreground">
                        {description}
                      </p>
                    ) : null}
                  </div>
                  {actions ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {actions}
                    </div>
                  ) : null}
                </div>
                {children}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
