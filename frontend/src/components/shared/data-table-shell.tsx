import type { ReactNode } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface DataTableShellProps {
  table: ReactNode;
  mobileCards: ReactNode;
  footer?: ReactNode;
  className?: string;
}

export function DataTableShell({
  table,
  mobileCards,
  footer,
  className,
}: DataTableShellProps) {
  return (
    <div className={cn("space-y-4", className)}>
      <Card className="overflow-hidden py-0">
        <CardContent className="p-0">
          <div className="hidden md:block">{table}</div>
          <div className="p-3 md:hidden">{mobileCards}</div>
        </CardContent>
      </Card>
      {footer ? (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          {footer}
        </div>
      ) : null}
    </div>
  );
}
