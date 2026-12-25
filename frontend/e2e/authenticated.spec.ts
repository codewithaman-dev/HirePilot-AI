import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const VIEWPORT_MATRIX = [
  { width: 320, height: 568 },
  { width: 375, height: 812 },
  { width: 430, height: 932 },
  { width: 600, height: 960 },
  { width: 768, height: 1024 },
  { width: 1024, height: 1366 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
] as const;

const WORKSPACE_ROUTES = [
  "/dashboard",
  "/candidates",
  "/resumes",
  "/jobs",
  "/matching",
  "/assistant",
  "/interviews",
  "/approvals",
  "/evaluations",
  "/settings",
] as const;

const ADMIN_ROUTES = [
  "/admin",
  "/admin/users",
  "/admin/organizations",
  "/admin/ai-monitoring",
  "/admin/agent-logs",
  "/admin/audit-logs",
  "/admin/settings",
] as const;

const AXE_TAGS = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22a",
  "wcag22aa",
];

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard(?:\?.*)?$/, { timeout: 20_000 });
}

test.describe("Authenticated workspace E2E (live staging)", () => {
  const email = process.env.E2E_TEST_EMAIL?.trim() ?? "";
  const password = process.env.E2E_TEST_PASSWORD?.trim() ?? "";

  test.skip(
    !email || !password,
    "Set E2E_TEST_EMAIL and E2E_TEST_PASSWORD for live staging E2E"
  );

  test("rejects unauthenticated access to /dashboard and /admin", async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();

    for (const route of ["/dashboard", "/admin"]) {
      const response = await page.request.get(route, { maxRedirects: 0 });
      expect(response.headers()["x-robots-tag"]).toBe("noindex, nofollow");
      if (response.status() >= 300 && response.status() < 400) {
        expect(response.headers().location ?? "").toContain("/login");
      } else {
        await page.goto(route, { waitUntil: "networkidle" });
        const bodyText = await page.textContent("body");
        expect(bodyText ?? "").toMatch(/sign in|access required|authentication/i);
      }
    }

    await context.close();
  });

  test("logs in and audits all workspace routes across 10 viewports + axe WCAG AA", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await signIn(page, email, password);

    for (const route of WORKSPACE_ROUTES) {
      const response = await page.goto(route, { waitUntil: "networkidle" });
      expect(response?.status(), `${route} HTTP status`).toBe(200);
      expect(
        response?.headers()["x-robots-tag"],
        `${route} X-Robots-Tag`
      ).toBe("noindex, nofollow");

      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);

      const axeResults = await new AxeBuilder({ page })
        .withTags(AXE_TAGS)
        .analyze();
      expect(axeResults.violations, `${route} axe violations`).toEqual([]);

      for (const viewport of VIEWPORT_MATRIX) {
        await page.setViewportSize(viewport);
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth
        );
        expect(
          overflow,
          `${route} horizontal overflow at ${viewport.width}x${viewport.height}`
        ).toBeLessThanOrEqual(1);
      }

      if (route === "/settings") {
        const auditTab = page.getByRole("tab", { name: /audit logs/i });
        if ((await auditTab.count()) > 0) {
          await auditTab.click();
          await expect(
            page.getByRole("tabpanel", { name: /audit logs/i })
          ).toBeVisible();
        }
      }
    }

    expect(consoleErrors, "Console errors").toEqual([]);
    expect(pageErrors, "Page errors").toEqual([]);
  });
});

test.describe("Authenticated Super Admin E2E (optional)", () => {
  const adminEmail = process.env.E2E_ADMIN_EMAIL?.trim() ?? "";
  const adminPassword = process.env.E2E_ADMIN_PASSWORD?.trim() ?? "";

  test.skip(
    !adminEmail || !adminPassword,
    "Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD for live Super Admin E2E"
  );

  test("sweeps all /admin routes for noindex, single h1, overflow, and axe AA", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await signIn(page, adminEmail, adminPassword);

    for (const route of ADMIN_ROUTES) {
      const response = await page.goto(route, { waitUntil: "networkidle" });
      expect(response?.status(), `${route} HTTP status`).toBe(200);
      expect(
        response?.headers()["x-robots-tag"],
        `${route} X-Robots-Tag`
      ).toBe("noindex, nofollow");

      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);

      const axeResults = await new AxeBuilder({ page })
        .withTags(AXE_TAGS)
        .analyze();
      expect(axeResults.violations, `${route} axe violations`).toEqual([]);

      for (const viewport of VIEWPORT_MATRIX) {
        await page.setViewportSize(viewport);
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth
        );
        expect(
          overflow,
          `${route} overflow at ${viewport.width}x${viewport.height}`
        ).toBeLessThanOrEqual(1);
      }
    }

    expect(consoleErrors, "Admin console errors").toEqual([]);
    expect(pageErrors, "Admin page errors").toEqual([]);
  });
});
