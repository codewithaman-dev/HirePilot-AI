import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

export const VIEWPORT_MATRIX = [
  { name: "mobile-xs", width: 320, height: 568 },
  { name: "mobile-sm", width: 375, height: 812 },
  { name: "mobile-lg", width: 430, height: 932 },
  { name: "tablet-sm", width: 600, height: 960 },
  { name: "tablet-portrait", width: 768, height: 1024 },
  { name: "tablet-landscape", width: 1024, height: 1366 },
  { name: "laptop-sm", width: 1280, height: 800 },
  { name: "desktop-md", width: 1440, height: 900 },
  { name: "desktop-lg", width: 1920, height: 1080 },
  { name: "desktop-xl", width: 2560, height: 1440 },
] as const;

const NOINDEX_CHECK_ROUTES = ["/login", "/settings", "/admin"] as const;

test.describe("Smoke: headers, responsive overflow, and WCAG AA", () => {
  for (const route of NOINDEX_CHECK_ROUTES) {
    test(`emits X-Robots-Tag noindex, nofollow on ${route}`, async ({
      request,
    }) => {
      const response = await request.get(route, { maxRedirects: 0 });
      expect(response.headers()["x-robots-tag"]).toBe("noindex, nofollow");
    });
  }

  for (const viewport of VIEWPORT_MATRIX) {
    test(`no horizontal overflow on /login at ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.goto("/login", { waitUntil: "domcontentloaded" });
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(1);
    });
  }

  test("passes axe-core WCAG 2.0/2.1/2.2 A/AA audit on /login", async ({
    page,
  }) => {
    await page.goto("/login", { waitUntil: "networkidle" });
    const results = await new AxeBuilder({ page })
      .withTags([
        "wcag2a",
        "wcag2aa",
        "wcag21a",
        "wcag21aa",
        "wcag22a",
        "wcag22aa",
      ])
      .analyze();
    expect(results.violations).toEqual([]);
  });
});
