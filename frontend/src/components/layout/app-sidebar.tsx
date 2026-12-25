"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck } from "lucide-react";

import { APP_NAV_ITEMS } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";

interface SidebarNavContentProps {
  workspaceName?: string | null;
  pendingApprovalsCount?: number;
  onNavigate?: () => void;
}

function SidebarNavContent({
  workspaceName,
  pendingApprovalsCount = 0,
  onNavigate,
}: SidebarNavContentProps) {
  const pathname = usePathname();

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <Link
        href="/dashboard"
        onClick={onNavigate}
        className="flex h-16 shrink-0 items-center gap-3 border-b border-sidebar-border px-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <ShieldCheck
            className="size-4 text-hp-teal"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">
            HirePilot AI
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {workspaceName || "Talent Operations"}
          </p>
        </div>
      </Link>

      <ScrollArea className="flex-1 px-3 py-4">
        <nav aria-label="Workspace navigation" className="space-y-0.5">
          {APP_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.id}
                href={item.href}
                onClick={onNavigate}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "group relative flex h-11 items-center justify-between rounded-lg px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 md:h-9",
                  isActive
                    ? "bg-muted font-medium text-foreground"
                    : "font-normal text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                )}
              >
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-2 left-0 top-2 w-0.5 rounded-r bg-hp-accent"
                  />
                ) : null}
                <span className="flex min-w-0 items-center gap-2.5">
                  <Icon
                    strokeWidth={1.5}
                    className={cn(
                      "size-4 shrink-0 transition-colors",
                      isActive
                        ? "text-foreground"
                        : "text-muted-foreground group-hover:text-foreground"
                    )}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === "approvals" && pendingApprovalsCount > 0 ? (
                  <span className="ml-2 font-mono text-xs font-medium tabular-nums text-hp-accent-text">
                    {pendingApprovalsCount}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>
      </ScrollArea>

      <div className="border-t border-sidebar-border px-4 py-3">
        <div className="rounded-lg border border-sidebar-border bg-background px-3 py-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-foreground">
              Governance
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-hp-teal-text">
              <span
                className="size-1.5 rounded-full bg-hp-teal"
                aria-hidden="true"
              />
              Active
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Org-isolated &amp; audit logged
          </p>
        </div>
      </div>
    </div>
  );
}

export interface AppSidebarProps {
  workspaceName?: string | null;
  pendingApprovalsCount?: number;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
}

export function AppSidebar({
  workspaceName,
  pendingApprovalsCount = 0,
  mobileOpen,
  onMobileOpenChange,
}: AppSidebarProps) {
  return (
    <>
      <aside className="hidden w-64 shrink-0 border-r border-sidebar-border bg-sidebar lg:block">
        <SidebarNavContent
          workspaceName={workspaceName}
          pendingApprovalsCount={pendingApprovalsCount}
        />
      </aside>

      <Sheet open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <SheetContent side="left" className="w-[min(88vw,320px)] p-0">
          <SheetHeader className="sr-only">
            <SheetTitle>HirePilot AI Navigation</SheetTitle>
            <SheetDescription>
              Primary navigation links for your workspace
            </SheetDescription>
          </SheetHeader>
          <SidebarNavContent
            workspaceName={workspaceName}
            pendingApprovalsCount={pendingApprovalsCount}
            onNavigate={() => onMobileOpenChange(false)}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}
