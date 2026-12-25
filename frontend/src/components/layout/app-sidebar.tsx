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
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-[#E2E8F0] px-5">
        <div className="flex size-8 items-center justify-center rounded-lg bg-[#101828] text-white">
          <ShieldCheck className="size-4 text-[#14B8A6]" strokeWidth={1.75} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[#101828]">
            HirePilot AI
          </p>
          <p className="truncate text-xs text-[#667085]">
            {workspaceName || "Talent Operations"}
          </p>
        </div>
      </div>

      <ScrollArea className="flex-1 px-3 py-4">
        <nav aria-label="Workspace navigation" className="space-y-0.5">
          {APP_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.id}
                href={item.href}
                onClick={onNavigate}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "group relative flex h-9 items-center justify-between rounded-lg px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/40",
                  isActive
                    ? "bg-[#F1F5F9] font-medium text-[#101828]"
                    : "font-normal text-[#475467] hover:bg-[#F8FAFC] hover:text-[#101828]"
                )}
              >
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-[#635BFF]"
                  />
                ) : null}
                <span className="flex min-w-0 items-center gap-2.5">
                  <Icon
                    strokeWidth={1.5}
                    className={cn(
                      "size-4 shrink-0 transition-colors",
                      isActive
                        ? "text-[#101828]"
                        : "text-[#667085] group-hover:text-[#101828]"
                    )}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === "approvals" && pendingApprovalsCount > 0 ? (
                  <span className="ml-2 font-mono text-xs font-medium tabular-nums text-[#635BFF]">
                    {pendingApprovalsCount}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>
      </ScrollArea>

      <div className="border-t border-[#E2E8F0] px-4 py-3">
        <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#475467]">
              Governance
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E]">
              <span className="size-1.5 rounded-full bg-[#14B8A6]" aria-hidden="true" />
              Active
            </span>
          </div>
          <p className="mt-1 text-xs text-[#667085]">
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
      <aside className="hidden w-64 shrink-0 border-r border-[#E2E8F0] bg-white lg:block">
        <SidebarNavContent
          workspaceName={workspaceName}
          pendingApprovalsCount={pendingApprovalsCount}
        />
      </aside>

      <Sheet open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <SheetContent side="left" className="w-72 p-0">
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
