import { describe, expect, it } from "vitest";

import {
  ABOUT_CONTENT,
  CONTACT_INFO,
  FAQ_ITEMS,
  FEATURES_CATALOG,
  HERO_CONTENT,
  MARKETING_FOOTER_LINKS,
  MARKETING_NAV_LINKS,
  PRICING_PLANS,
  PRIVACY_SECTIONS,
  SECURITY_CONTROLS,
  SOLUTIONS_LIST,
  TERMS_SECTIONS,
  WORKFLOW_STEPS,
} from "@/lib/marketing-content";

const BANNED_SLOP_PATTERNS = [
  /lorem ipsum/i,
  /\brevolutioniz(e|ing)\b/i,
  /\bgame[- ]chang(er|ing)\b/i,
  /\bsupercharg(e|ing)\b/i,
  /\bunleash\b/i,
  /\b10x faster\b/i,
  /\btrusted by \d+/i,
  /\b\d+[.,]?\d*\s*\/\s*5\s*stars?\b/i,
  /acme corp/i,
  /globex/i,
  /initech/i,
];

const UNSHIPPED_CLAIMS = [
  /ai voice interview/i,
  /live video interview agent/i,
  /automated stripe billing/i,
  /candidate assessment portal/i,
  /client approval portal/i,
];

function collectStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(collectStrings);
  if (value && typeof value === "object") {
    return Object.values(value).flatMap(collectStrings);
  }
  return [];
}

describe("marketing-content", () => {
  it("exports structured data for every public marketing route", () => {
    expect(MARKETING_NAV_LINKS.length).toBeGreaterThanOrEqual(4);
    expect(MARKETING_FOOTER_LINKS.length).toBeGreaterThanOrEqual(2);
    expect(HERO_CONTENT.headline.length).toBeGreaterThan(10);
    expect(HERO_CONTENT.primaryCta.href).toBe("/signup");
    expect(WORKFLOW_STEPS.length).toBeGreaterThanOrEqual(4);
    expect(FEATURES_CATALOG.length).toBeGreaterThanOrEqual(8);
    expect(SOLUTIONS_LIST.length).toBeGreaterThanOrEqual(3);
    expect(SECURITY_CONTROLS.length).toBeGreaterThanOrEqual(6);
    expect(ABOUT_CONTENT.principles.length).toBeGreaterThanOrEqual(3);
    expect(FAQ_ITEMS.length).toBeGreaterThanOrEqual(6);
    expect(PRIVACY_SECTIONS.length).toBeGreaterThanOrEqual(4);
    expect(TERMS_SECTIONS.length).toBeGreaterThanOrEqual(4);
    expect(CONTACT_INFO.isEndpointConfigured).toBe(false);
  });

  it("marks every proposed pricing plan as illustrative without fake live prices", () => {
    expect(PRICING_PLANS.length).toBe(3);
    for (const plan of PRICING_PLANS) {
      expect(plan.isIllustrative).toBe(true);
      expect(plan.priceLabel).not.toMatch(/\$\s*\d+/);
      expect(plan.features.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("contains zero lorem ipsum, AI hype slop, fake companies, or unshipped feature claims", () => {
    const allText = collectStrings({
      HERO_CONTENT,
      WORKFLOW_STEPS,
      FEATURES_CATALOG,
      SOLUTIONS_LIST,
      SECURITY_CONTROLS,
      ABOUT_CONTENT,
      FAQ_ITEMS,
      PRICING_PLANS,
      PRIVACY_SECTIONS,
      TERMS_SECTIONS,
      CONTACT_INFO,
    }).join("\n");

    for (const pattern of BANNED_SLOP_PATTERNS) {
      expect(allText).not.toMatch(pattern);
    }
    for (const pattern of UNSHIPPED_CLAIMS) {
      expect(allText).not.toMatch(pattern);
    }
  });

  it("cites verified architecture facts in security controls", () => {
    const text = collectStrings(SECURITY_CONTROLS).join(" ");
    expect(text).toContain("21");
    expect(text.toLowerCase()).toContain("rls");
    expect(text.toLowerCase()).toContain("rbac");
    expect(text.toLowerCase()).toContain("signed url");
    expect(text.toLowerCase()).toContain("prompt");
    expect(text.toLowerCase()).toContain("audit");
  });
});
