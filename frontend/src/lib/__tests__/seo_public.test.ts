import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({
  Inter: () => ({ variable: "--font-inter" }),
  JetBrains_Mono: () => ({ variable: "--font-jetbrains-mono" }),
}));

vi.mock("@/app/providers", () => ({
  Providers: ({ children }: { children: unknown }) => children,
}));

const EXPECTED_PUBLIC_URLS = [
  "/",
  "/features",
  "/solutions",
  "/security",
  "/pricing",
  "/about",
  "/faq",
  "/contact",
  "/blog",
  "/privacy",
  "/terms",
];

const EXPECTED_BLOG_URLS = [
  "/blog/explainable-ai-candidate-matching",
  "/blog/grounded-rag-candidate-search",
  "/blog/human-in-the-loop-hiring-approvals",
];

describe("Phase 5 Public Marketing SEO Foundation", () => {
  it("keeps root layout noindex while (marketing) layout explicitly enables indexing", async () => {
    const rootLayout = await import("@/app/layout");
    expect(rootLayout.metadata.robots).toEqual({ index: false, follow: false });
    expect(rootLayout.metadata.metadataBase).toBeInstanceOf(URL);
    expect(rootLayout.metadata.twitter).toBeDefined();

    const marketingLayout = await import("@/app/(marketing)/layout");
    expect(marketingLayout.metadata.robots).toEqual({
      index: true,
      follow: true,
    });
  });

  it("exports unique metadata and canonical URL for every public marketing page", async () => {
    const pages = await Promise.all([
      import("@/app/(marketing)/page"),
      import("@/app/(marketing)/features/page"),
      import("@/app/(marketing)/solutions/page"),
      import("@/app/(marketing)/security/page"),
      import("@/app/(marketing)/pricing/page"),
      import("@/app/(marketing)/about/page"),
      import("@/app/(marketing)/faq/page"),
      import("@/app/(marketing)/contact/page"),
      import("@/app/(marketing)/blog/page"),
      import("@/app/(marketing)/privacy/page"),
      import("@/app/(marketing)/terms/page"),
    ]);

    const titles = new Set<string>();
    const descriptions = new Set<string>();
    const canonicals = new Set<string>();

    for (const mod of pages) {
      const title =
        typeof mod.metadata.title === "string"
          ? mod.metadata.title
          : mod.metadata.title &&
              typeof mod.metadata.title === "object" &&
              "absolute" in mod.metadata.title &&
              typeof mod.metadata.title.absolute === "string"
            ? mod.metadata.title.absolute
            : "";
      const description = mod.metadata.description ?? "";
      const canonical =
        typeof mod.metadata.alternates?.canonical === "string"
          ? mod.metadata.alternates.canonical
          : "";

      expect(title.length).toBeGreaterThan(0);
      expect(description.length).toBeGreaterThan(0);
      expect(canonical.startsWith("/")).toBe(true);

      titles.add(title);
      descriptions.add(description);
      canonicals.add(canonical);
    }

    expect(titles.size).toBe(11);
    expect(descriptions.size).toBe(11);
    expect(canonicals.size).toBe(11);
    expect([...canonicals].sort()).toEqual([...EXPECTED_PUBLIC_URLS].sort());
  });

  it("generates static params and unique canonical metadata for every blog post", async () => {
    const blogPostPage = await import("@/app/(marketing)/blog/[slug]/page");
    const params = blogPostPage.generateStaticParams();
    expect(params.map((p) => `/blog/${p.slug}`).sort()).toEqual(
      [...EXPECTED_BLOG_URLS].sort()
    );

    const titles = new Set<string>();
    for (const { slug } of params) {
      const meta = await blogPostPage.generateMetadata({
        params: Promise.resolve({ slug }),
      });
      expect(typeof meta.title).toBe("string");
      expect(meta.alternates?.canonical).toBe(`/blog/${slug}`);
      titles.add(meta.title as string);
    }
    expect(titles.size).toBe(3);
  });

  it("robots.ts allows public pages, disallows private/auth routes, and exposes sitemap", async () => {
    const { default: robots } = await import("@/app/robots");
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules[0] : result.rules;

    expect(result.sitemap).toMatch(/\/sitemap\.xml$/);
    expect(rules.allow).toEqual(expect.arrayContaining(EXPECTED_PUBLIC_URLS));
    expect(rules.disallow).toEqual(
      expect.arrayContaining([
        "/dashboard",
        "/admin",
        "/candidates",
        "/login",
        "/signup",
        "/verify-email",
      ])
    );
  });

  it("sitemap.ts includes only public marketing routes and excludes all private paths", async () => {
    const { default: sitemap } = await import("@/app/sitemap");
    const entries = sitemap();
    const pathnames = entries.map((entry) => new URL(entry.url).pathname);

    expect(pathnames.sort()).toEqual(
      [...EXPECTED_PUBLIC_URLS, ...EXPECTED_BLOG_URLS].sort()
    );
    for (const privatePrefix of [
      "/dashboard",
      "/admin",
      "/candidates",
      "/jobs",
      "/login",
      "/signup",
    ]) {
      expect(pathnames.some((p) => p.startsWith(privatePrefix))).toBe(false);
    }
  });

  it("manifest.ts returns valid brand metadata", async () => {
    const { default: manifest } = await import("@/app/manifest");
    const result = manifest();
    expect(result.name).toBe("HirePilot AI");
    expect(result.theme_color).toBe("#101828");
    expect(result.background_color).toBe("#F8FAFC");
  });

  it("ships public/llms.txt listing public pages without private tenant routes", () => {
    const llmsPath = path.resolve(process.cwd(), "public/llms.txt");
    expect(fs.existsSync(llmsPath)).toBe(true);
    const content = fs.readFileSync(llmsPath, "utf8");
    expect(content).toContain("# HirePilot AI");
    expect(content).toContain("/features");
    expect(content).not.toContain("/dashboard");
    expect(content).not.toContain("/admin");
  });
});
