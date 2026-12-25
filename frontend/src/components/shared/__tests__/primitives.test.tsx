// @vitest-environment happy-dom
import fs from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { Users } from "lucide-react";
import { describe, expect, it, vi } from "vitest";

vi.mock("motion/react", async () => {
  const React = await import("react");
  return {
    motion: {
      div: React.forwardRef<HTMLDivElement, React.ComponentProps<"div">>(
        function MockMotionDiv(
          { children, ...rest },
          ref
        ) {
          const domProps = Object.fromEntries(
            Object.entries(rest).filter(
              ([k]) => !["initial", "animate", "exit", "transition"].includes(k)
            )
          );
          return (
            <div ref={ref} {...domProps}>
              {children}
            </div>
          );
        }
      ),
    },
  };
});

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { DataTableShell } from "@/components/shared/data-table-shell";
import { MobileCardList } from "@/components/shared/mobile-card-list";

describe("Phase 3 Design System Tokens & Shared Primitives", () => {
  it("contains zero hardcoded 6-digit hex colors in ui/ and shared/ components", () => {
    const dirs = [
      path.resolve(process.cwd(), "src/components/ui"),
      path.resolve(process.cwd(), "src/components/shared"),
    ];
    const offending: string[] = [];
    for (const dir of dirs) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith(".tsx")) continue;
        const content = fs.readFileSync(path.join(dir, entry.name), "utf8");
        const matches = content.match(/#[0-9A-Fa-f]{6}/g);
        if (matches?.length) {
          offending.push(`${entry.name}: ${matches.join(", ")}`);
        }
      }
    }
    expect(offending).toEqual([]);
  });

  it("uses WCAG AA-safe semantic token classes on Badge variants", () => {
    render(
      <div>
        <Badge variant="accent">Accent</Badge>
        <Badge variant="teal">Teal</Badge>
        <Badge variant="success">Success</Badge>
        <Badge variant="warning">Warning</Badge>
        <Badge variant="destructive">Error</Badge>
      </div>
    );

    const accent = screen.getByText("Accent");
    expect(accent.className).toContain("text-hp-accent-text");
    expect(accent.className).toContain("bg-hp-accent-soft");

    expect(screen.getByText("Teal").className).toContain("text-hp-teal-text");
    expect(screen.getByText("Success").className).toContain("text-hp-success-text");
    expect(screen.getByText("Warning").className).toContain("text-hp-warning-text");
    expect(screen.getByText("Error").className).toContain("text-hp-error-text");
  });

  it("provides mobile-friendly touch target sizing on Button", () => {
    render(
      <div>
        <Button>Default</Button>
        <Button size="sm">Small</Button>
        <Button size="icon" aria-label="Icon button" />
      </div>
    );

    expect(screen.getByRole("button", { name: "Default" }).className).toMatch(
      /h-10\s+md:h-9/
    );
    expect(screen.getByRole("button", { name: "Small" }).className).toMatch(
      /h-9\s+md:h-8/
    );
    expect(screen.getByRole("button", { name: "Icon button" }).className).toMatch(
      /size-10\s+md:size-9/
    );
  });

  it("uses mobile-safe widths on SheetContent for 320px viewports", () => {
    render(
      <Sheet open>
        <SheetContent side="left">
          <SheetTitle>Nav</SheetTitle>
        </SheetContent>
      </Sheet>
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("w-[min(88vw,320px)]");
  });

  it("renders EmptyState with configurable headingAs defaulting to h2", () => {
    const { rerender } = render(
      <EmptyState
        icon={Users}
        title="Default heading"
        description="Default desc"
      />
    );
    expect(screen.getByRole("heading", { level: 2, name: "Default heading" })).toBeInTheDocument();

    rerender(
      <EmptyState
        icon={Users}
        headingAs="h1"
        title="Primary heading"
        description="Primary desc"
      />
    );
    expect(screen.getByRole("heading", { level: 1, name: "Primary heading" })).toBeInTheDocument();
  });

  it("renders PageHeader with h1, description, breadcrumbs, and actions", () => {
    render(
      <PageHeader
        title="Candidates"
        description="Manage tenant-isolated candidate records."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Candidates" },
        ]}
        actions={<Button>Add candidate</Button>}
      />
    );

    expect(screen.getByRole("heading", { level: 1, name: "Candidates" })).toBeInTheDocument();
    expect(screen.getByText("Manage tenant-isolated candidate records.")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "breadcrumb" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add candidate" })).toBeInTheDocument();
  });

  it("renders StatusBadge variants with optional status dot", () => {
    render(<StatusBadge status="success" label="Parsed" showDot />);
    const badge = screen.getByText("Parsed");
    expect(badge.className).toContain("text-hp-success-text");
  });

  it("renders DataTableShell with desktop table slot, mobile card slot, and pagination", () => {
    render(
      <DataTableShell
        table={<div>Desktop table</div>}
        mobileCards={<div>Mobile cards</div>}
        footer={<div>Showing 1-10 of 20</div>}
      />
    );

    expect(screen.getByText("Desktop table").parentElement?.className).toContain("hidden md:block");
    expect(screen.getByText("Mobile cards").parentElement?.className).toContain("md:hidden");
    expect(screen.getByText("Showing 1-10 of 20")).toBeInTheDocument();
  });

  it("renders MobileCardList items and empty fallback", () => {
    const { rerender } = render(
      <MobileCardList
        items={[{ id: "1", name: "Ada Lovelace" }]}
        keyExtractor={(item) => item.id}
        renderItem={(item) => <div>{item.name}</div>}
      />
    );
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();

    rerender(
      <MobileCardList
        items={[]}
        keyExtractor={(item: { id: string }) => item.id}
        renderItem={() => <div />}
        emptyMessage="No records found"
      />
    );
    expect(screen.getByText("No records found")).toBeInTheDocument();
  });
});
