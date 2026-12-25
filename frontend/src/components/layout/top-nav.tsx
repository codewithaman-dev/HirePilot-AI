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
  onOpenMobileMenu: () => void;
}

export function TopNav({
  workspace,
  overview,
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

  const pendingCount = overview?.counts.pending_approvals ?? 0;
  const recentAudit = overview?.recent_audit_logs.slice(0, 4) ?? [];
  const pendingApprovals = overview?.pending_approvals.slice(0, 3) ?? [];

  const displayName =
    workspace.profile?.full_name ||
    (workspace.user?.user_metadata?.full_name as string | undefined) ||
    workspace.user?.email ||
    "Guest Session";

  const roleLabel = workspace.profile?.role ?? (workspace.user ? "pending" : "visitor");
  const organizationName =
    workspace.profile?.organization?.name ??
    (workspace.needsOnboarding ? "Organization setup required" : "No organization");

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[#E2E8F0] bg-white px-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onOpenMobileMenu}
          className="lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="size-5" />
        </Button>
        <div className="min-w-0">
          <p className="truncate text-base font-semibold tracking-tight text-[#101828] sm:text-lg">
            {currentNav.label}
          </p>
          <p className="hidden truncate text-xs text-[#667085] sm:block">
            {currentNav.subtitle}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3">
        <div className="relative hidden md:block">
          <form onSubmit={handleSearchSubmit} className="relative w-64 lg:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#667085]"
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
              className="h-9 bg-[#F8FAFC] pl-9 text-sm"
            />
          </form>

          {searchOpen && searchQuery.trim().length > 0 ? (
            <div className="absolute right-0 left-0 top-11 z-40 rounded-lg border border-[#E2E8F0] bg-white p-1.5 shadow-[0_8px_24px_rgba(16,24,40,0.06)]">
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
                          className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-[#101828] hover:bg-slate-100"
                        >
                          <Icon className="size-4 text-[#635BFF]" aria-hidden="true" />
                          <div className="min-w-0">
                            <p className="truncate font-medium">{item.label}</p>
                            <p className="truncate text-xs text-[#667085]">
                              {item.subtitle}
                            </p>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="px-3 py-2 text-xs text-[#667085]">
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
              <Bell className="size-4 text-[#1D2939]" strokeWidth={1.5} />
              {pendingCount > 0 ? (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#101828] px-1 font-mono text-[10px] font-medium tabular-nums text-white">
                  {pendingCount}
                </span>
              ) : null}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-80 p-0 sm:w-96" align="end">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-[#101828]">
                  Workspace Activity
                </p>
                <p className="text-xs text-[#667085]">
                  Pending approvals &amp; recent audit log
                </p>
              </div>
              <Badge variant={pendingCount > 0 ? "accent" : "secondary"}>
                {pendingCount} pending
              </Badge>
            </div>

            <div className="max-h-80 space-y-3 overflow-y-auto p-4">
              {!workspace.user ? (
                <p className="text-xs leading-relaxed text-[#667085]">
                  Sign in to view tenant-scoped approval requests and audit events.
                </p>
              ) : workspace.needsOnboarding ? (
                <div className="space-y-2">
                  <p className="text-xs text-[#667085]">
                    Complete workspace onboarding to activate your tenant audit stream.
                  </p>
                  <Button asChild size="sm" variant="accent" className="w-full">
                    <Link href="/onboarding">Complete onboarding</Link>
                  </Button>
                </div>
              ) : pendingApprovals.length === 0 && recentAudit.length === 0 ? (
                <p className="text-xs text-[#667085]">
                  No pending approvals or recent audit events recorded yet.
                </p>
              ) : (
                <>
                  {pendingApprovals.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-[#667085]">
                        Pending approvals
                      </p>
                      {pendingApprovals.map((approval) => (
                        <Link
                          key={approval.id}
                          href="/approvals"
                          className="block rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 transition-colors hover:border-[#635BFF]/40"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-medium text-[#101828]">
                              {approval.action_type}
                            </span>
                            <Badge variant="accent">Pending</Badge>
                          </div>
                          {approval.rationale ? (
                            <p className="mt-1 line-clamp-2 text-xs text-[#667085]">
                              {approval.rationale}
                            </p>
                          ) : null}
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {recentAudit.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-[#667085]">
                        Recent audit trail
                      </p>
                      {recentAudit.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-start justify-between gap-2 border-b border-[#E2E8F0] pb-2 last:border-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-[#101828]">
                              {entry.action}
                            </p>
                            <p className="truncate text-xs text-[#667085]">
                              {entry.entity_type} · {entry.actor_type}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-xs tabular-nums text-[#667085]">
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
                className="text-xs font-medium text-[#635BFF] hover:underline"
              >
                Review approvals
              </Link>
              <Link
                href="/settings"
                className="text-xs font-medium text-[#667085] hover:text-[#101828]"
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
              className="h-9 gap-2 px-2.5"
              aria-label="User account menu"
            >
              <Avatar className="size-6">
                <AvatarFallback className="bg-[#101828] text-[10px]">
                  {getInitials(displayName, workspace.user?.email)}
                </AvatarFallback>
              </Avatar>
              <span className="hidden max-w-32 truncate text-xs font-medium text-[#101828] sm:inline">
                {displayName}
              </span>
              <ChevronDown className="size-3.5 text-[#667085]" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="space-y-1.5 font-normal">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-semibold text-[#101828]">
                  {displayName}
                </p>
                <Badge variant="teal" className="capitalize">
                  {roleLabel.replace("_", " ")}
                </Badge>
              </div>
              {workspace.user?.email ? (
                <p className="truncate text-xs text-[#667085]">
                  {workspace.user.email}
                </p>
              ) : null}
              <div className="flex items-center gap-1.5 pt-0.5 text-xs text-[#667085]">
                <Building2 className="size-3.5 shrink-0 text-[#635BFF]" />
                <span className="truncate">{organizationName}</span>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />

            {workspace.needsOnboarding ? (
              <DropdownMenuItem asChild>
                <Link href="/onboarding">
                  <ShieldAlert className="size-4 text-[#635BFF]" />
                  Complete onboarding
                </Link>
              </DropdownMenuItem>
            ) : null}

            {workspace.profile?.is_super_admin === true ? (
              <DropdownMenuItem asChild>
                <Link href="/admin">
                  <ShieldCheck className="size-4 text-[#14B8A6]" aria-hidden="true" />
                  Super Admin
                </Link>
              </DropdownMenuItem>
            ) : null}

            <DropdownMenuItem asChild>
              <Link href="/settings">
                <Settings className="size-4 text-[#667085]" />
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
                <LogOut className="size-4" />
                Sign out
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem asChild>
                <Link href="/login">
                  <LogIn className="size-4 text-[#635BFF]" />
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
