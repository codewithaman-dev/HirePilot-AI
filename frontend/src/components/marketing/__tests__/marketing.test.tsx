// @vitest-environment happy-dom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { HeroPreview } from "@/components/marketing/hero-preview";
import { JsonLd, serializeJsonLd } from "@/components/marketing/json-ld";
import { MarketingCta } from "@/components/marketing/marketing-cta";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { SectionHeading } from "@/components/marketing/section-heading";
import { MARKETING_FOOTER_LINKS, MARKETING_NAV_LINKS } from "@/lib/marketing-content";

vi.mock("next/navigation", () => ({
  usePathname: () => "/features",
}));

describe("marketing components", () => {
  it("renders MarketingHeader nav links, active state, CTAs, and opens mobile drawer", async () => {
    const user = userEvent.setup();
    render(<MarketingHeader />);

    const desktopNav = screen.getByRole("navigation", {
      name: "Primary marketing navigation",
    });
    for (const item of MARKETING_NAV_LINKS) {
      const link = within(desktopNav).getByRole("link", { name: item.label });
      expect(link).toHaveAttribute("href", item.href);
    }
    expect(
      within(desktopNav).getByRole("link", { name: "Features" })
    ).toHaveAttribute("aria-current", "page");

    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login"
    );
    expect(screen.getByRole("link", { name: "Get Started" })).toHaveAttribute(
      "href",
      "/signup"
    );

    const menuButton = screen.getByRole("button", { name: "Open menu" });
    expect(menuButton.className).toContain("size-11");
    await user.click(menuButton);

    const mobileNav = screen.getByRole("navigation", {
      name: "Mobile marketing navigation",
    });
    const mobileFeatures = within(mobileNav).getByRole("link", {
      name: "Features",
    });
    expect(mobileFeatures).toHaveAttribute("href", "/features");
    expect(mobileFeatures.className).toContain("min-h-11");
  });

  it("renders MarketingFooter groups without fabricated compliance claims", () => {
    const { container } = render(<MarketingFooter />);

    for (const group of MARKETING_FOOTER_LINKS) {
      expect(
        screen.getByRole("heading", { name: group.heading })
      ).toBeInTheDocument();
      for (const link of group.links) {
        expect(screen.getByRole("link", { name: link.label })).toHaveAttribute(
          "href",
          link.href
        );
      }
    }

    expect(container.textContent).not.toMatch(/soc\s*2\s*type\s*ii/i);
    expect(container.textContent).not.toMatch(/iso\s*27001/i);
  });

  it("labels HeroPreview explicitly as an illustrative workspace preview", () => {
    render(<HeroPreview />);
    expect(
      screen.getByText("Illustrative workspace preview")
    ).toBeInTheDocument();
    expect(screen.getByText("pgvector 768-dim RAG")).toBeInTheDocument();
    expect(screen.getByText("Approval-gated")).toBeInTheDocument();
  });

  it("escapes script breakout characters in JsonLd output", () => {
    const payload = {
      "@context": "https://schema.org",
      name: "Test </script><script>alert(1)</script> & co",
    };

    const serialized = serializeJsonLd(payload);
    expect(serialized).not.toContain("</script>");
    expect(serialized).toContain("\\u003c/script\\u003e");
    expect(serialized).toContain("\\u0026");

    const { container } = render(<JsonLd data={payload} />);
    const script = container.querySelector('script[type="application/ld+json"]');
    expect(script).not.toBeNull();
    expect(script?.innerHTML).not.toContain("</script>");
    expect(script?.innerHTML).toContain("\\u003c/script\\u003e");
  });

  it("renders SectionHeading with requested h1/h2 level, eyebrow, and description", () => {
    const { rerender } = render(
      <SectionHeading
        as="h1"
        eyebrow="Platform"
        title="Structured recruiting"
        description="Evidence-first hiring workflows."
      />
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Structured recruiting" })
    ).toBeInTheDocument();
    expect(screen.getByText("Platform")).toBeInTheDocument();
    expect(
      screen.getByText("Evidence-first hiring workflows.")
    ).toBeInTheDocument();

    rerender(<SectionHeading as="h2" title="Security controls" />);
    expect(
      screen.getByRole("heading", { level: 2, name: "Security controls" })
    ).toBeInTheDocument();
  });

  it("renders MarketingCta primary and secondary links", () => {
    render(
      <MarketingCta
        secondaryLabel="Contact us"
        secondaryHref="/contact"
      />
    );
    expect(
      screen.getByRole("link", { name: "Create workspace" })
    ).toHaveAttribute("href", "/signup");
    expect(screen.getByRole("link", { name: "Contact us" })).toHaveAttribute(
      "href",
      "/contact"
    );
  });
});
