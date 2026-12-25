"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Building2,
  ChevronDown,
  LogIn,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";

import type { WorkspaceState } from "@/hooks/use-workspace";
import { APP_NAV_ITEMS, getNavItemForPath } from "@/lib/navigation";
import type { DashboardOverviewResponse } from "@/lib/schemas";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || "HP").trim();
  const parts = source.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export interface TopNavProps {
  workspace: WorkspaceState;
  overview?: DashboardOverviewResponse;
  pendingApprovalsCount?: number;
  onOpenMobileMenu: () => void;
}

export function TopNav({
  workspace,
  overview,
  pendingApprovalsCount,
  onOpenMobileMenu,
}: TopNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const currentNav = getNavItemForPath(pathname);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);

  const filteredModules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return [];
    }
    return APP_NAV_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.keywords.some((kw) => kw.includes(q))
    );
  }, [searchQuery]);

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    const target = filteredModules[0];
    if (target) {
      setSearchOpen(false);
      setSearchQuery("");
      router.push(target.href);
    }
  }

  const pendingCount =
    pendingApprovalsCount ?? overview?.counts.pending_approvals ?? 0;
  const recentAudit = overview?.recent_audit_logs.slice(0, 4) ?? [];
  const pendingApprovals = overview?.pending_approvals.slice(0, 3) ?? [];

  const displayName =
    workspace.profile?.full_name ||
    (workspace.user?.user_metadata?.full_name as string | undefined) ||
    workspace.user?.email ||
    "Guest Session";

  const roleLabel =
    workspace.profile?.role ?? (workspace.user ? "pending" : "visitor");
  const organizationName =
    workspace.profile?.organization?.name ??
    (workspace.needsOnboarding
      ? "Organization setup required"
      : "No organization");

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 sm:gap-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onOpenMobileMenu}
          className="lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="size-5" aria-hidden="true" />
        </Button>
        <div className="min-w-0">
          <p className="truncate text-base font-semibold tracking-tight text-foreground sm:text-lg">
            {currentNav.label}
          </p>
          <p className="hidden truncate text-xs text-muted-foreground sm:block">
            {currentNav.subtitle}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <div className="relative hidden md:block">
          <form onSubmit={handleSearchSubmit} className="relative w-56 lg:w-72">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="global-module-search"
              name="moduleSearch"
              type="search"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setSearchOpen(event.target.value.trim().length > 0);
              }}
              onFocus={() => {
                if (searchQuery.trim().length > 0) setSearchOpen(true);
              }}
              onBlur={() => {
                setTimeout(() => setSearchOpen(false), 150);
              }}
              placeholder="Jump to module"
              aria-label="Jump to workspace module"
              className="h-9 bg-background pl-9 text-sm"
            />
          </form>

          {searchOpen && searchQuery.trim().length > 0 ? (
            <div className="absolute left-0 right-0 top-11 z-40 rounded-lg border border-border bg-popover p-1.5 shadow-[0_8px_24px_rgba(16,24,40,0.06)]">
              {filteredModules.length > 0 ? (
                <ul role="listbox" aria-label="Matching modules">
                  {filteredModules.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.id}>
                        <Link
                          href={item.href}
                          onMouseDown={(event) => {
                            event.preventDefault();
                            setSearchOpen(false);
                            setSearchQuery("");
                            router.push(item.href);
                          }}
                          className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-foreground hover:bg-muted"
                        >
                          <Icon
                            className="size-4 shrink-0 text-hp-accent"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-medium">{item.label}</p>
                            <p className="truncate text-xs text-muted-foreground">
                              {item.subtitle}
                            </p>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="px-3 py-2 text-xs text-muted-foreground">
                  No workspace modules match &ldquo;{searchQuery}&rdquo;.
                </p>
              )}
            </div>
          ) : null}
        </div>

        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Workspace notifications"
              className="relative"
            >
              <Bell className="size-4 text-foreground" strokeWidth={1.5} />
              {pendingCount > 0 ? (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 font-mono text-[11px] font-medium tabular-nums text-primary-foreground">
                  {pendingCount}
                </span>
              ) : null}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[min(92vw,24rem)] p-0" align="end">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Workspace Activity
                </p>
                <p className="text-xs text-muted-foreground">
                  Pending approvals &amp; recent audit log
                </p>
              </div>
              <Badge variant={pendingCount > 0 ? "accent" : "secondary"}>
                {pendingCount} pending
              </Badge>
            </div>

            <div className="max-h-80 space-y-3 overflow-y-auto p-4">
              {!workspace.user ? (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Sign in to view tenant-scoped approval requests and audit events.
                </p>
              ) : workspace.needsOnboarding ? (
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Complete workspace onboarding to activate your tenant audit stream.
                  </p>
                  <Button asChild size="sm" variant="accent" className="w-full">
                    <Link href="/onboarding">Complete onboarding</Link>
                  </Button>
                </div>
              ) : pendingApprovals.length === 0 && recentAudit.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {pendingCount > 0
                    ? `${pendingCount} approval ${pendingCount === 1 ? "request awaits" : "requests await"} human review.`
                    : "No pending approvals right now. View Overview or Approvals for full activity history."}
                </p>
              ) : (
                <>
                  {pendingApprovals.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-muted-foreground">
                        Pending approvals
                      </p>
                      {pendingApprovals.map((approval) => (
                        <Link
                          key={approval.id}
                          href="/approvals"
                          className="block rounded-lg border border-border bg-background p-2.5 transition-colors hover:border-hp-accent/40"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-medium text-foreground">
                              {approval.action_type}
                            </span>
                            <Badge variant="accent">Pending</Badge>
                          </div>
                          {approval.rationale ? (
                            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                              {approval.rationale}
                            </p>
                          ) : null}
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {recentAudit.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-muted-foreground">
                        Recent audit trail
                      </p>
                      {recentAudit.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-start justify-between gap-2 border-b border-border pb-2 last:border-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-foreground">
                              {entry.action}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {entry.entity_type} · {entry.actor_type}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                            {formatTimestamp(entry.created_at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </>
              )}
            </div>

            <Separator />
            <div className="flex items-center justify-between px-4 py-2.5">
              <Link
                href="/approvals"
                className="text-xs font-medium text-hp-accent-text hover:underline"
              >
                Review approvals
              </Link>
              <Link
                href="/settings"
                className="text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Governance settings
              </Link>
            </div>
          </PopoverContent>
        </Popover>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className="h-10 gap-2 px-2.5 md:h-9"
              aria-label="User account menu"
            >
              <Avatar className="size-6">
                <AvatarFallback className="bg-primary text-[11px] text-primary-foreground">
                  {getInitials(displayName, workspace.user?.email)}
                </AvatarFallback>
              </Avatar>
              <span className="hidden max-w-32 truncate text-xs font-medium text-foreground sm:inline">
                {displayName}
              </span>
              <ChevronDown
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="space-y-1.5 font-normal">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-semibold text-foreground">
                  {displayName}
                </p>
                <Badge variant="teal" className="capitalize">
                  {roleLabel.replace("_", " ")}
                </Badge>
              </div>
              {workspace.user?.email ? (
                <p className="truncate text-xs text-muted-foreground">
                  {workspace.user.email}
                </p>
              ) : null}
              <div className="flex items-center gap-1.5 pt-0.5 text-xs text-muted-foreground">
                <Building2
                  className="size-3.5 shrink-0 text-hp-accent"
                  aria-hidden="true"
                />
                <span className="truncate">{organizationName}</span>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />

            {workspace.needsOnboarding ? (
              <DropdownMenuItem asChild>
                <Link href="/onboarding">
                  <ShieldAlert
                    className="size-4 text-hp-accent"
                    aria-hidden="true"
                  />
                  Complete onboarding
                </Link>
              </DropdownMenuItem>
            ) : null}

            {workspace.profile?.is_super_admin === true ? (
              <DropdownMenuItem asChild>
                <Link href="/admin">
                  <ShieldCheck
                    className="size-4 text-hp-teal"
                    aria-hidden="true"
                  />
                  Super Admin
                </Link>
              </DropdownMenuItem>
            ) : null}

            <DropdownMenuItem asChild>
              <Link href="/settings">
                <Settings
                  className="size-4 text-muted-foreground"
                  aria-hidden="true"
                />
                Workspace settings
              </Link>
            </DropdownMenuItem>

            <DropdownMenuSeparator />
            {workspace.user ? (
              <DropdownMenuItem
                variant="destructive"
                onClick={() => {
                  void workspace.signOut().then(() => {
                    router.replace("/login");
                    router.refresh();
                  });
                }}
              >
                <LogOut className="size-4" aria-hidden="true" />
                Sign out
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem asChild>
                <Link href="/login">
                  <LogIn className="size-4 text-hp-accent" aria-hidden="true" />
                  Sign in
                </Link>
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
