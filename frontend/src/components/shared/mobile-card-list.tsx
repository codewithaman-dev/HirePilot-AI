import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export interface MobileCardListProps<T> {
  items: readonly T[];
  keyExtractor: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  emptyMessage?: string;
  className?: string;
}

export function MobileCardList<T>({
  items,
  keyExtractor,
  renderItem,
  emptyMessage = "No items to display.",
  className,
}: MobileCardListProps<T>) {
  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-background px-4 py-8 text-center text-sm text-muted-foreground">
        {emptyMessage}
      </div>
    );
  }

  return (
    <ul className={cn("space-y-3", className)}>
      {items.map((item) => (
        <li
          key={keyExtractor(item)}
          className="rounded-xl border border-border bg-card p-4"
        >
          {renderItem(item)}
        </li>
      ))}
    </ul>
  );
}
