import { describe, expect, it } from "vitest";

import {
  BLOG_POSTS,
  getAllBlogSlugs,
  getBlogPostBySlug,
} from "@/lib/blog-content";

const REQUIRED_SLUGS = [
  "explainable-ai-candidate-matching",
  "grounded-rag-candidate-search",
  "human-in-the-loop-hiring-approvals",
];

describe("blog-content", () => {
  it("contains all 3 required technical articles authored by HirePilot AI Engineering", () => {
    expect(BLOG_POSTS.length).toBe(3);
    expect(getAllBlogSlugs().sort()).toEqual([...REQUIRED_SLUGS].sort());

    for (const post of BLOG_POSTS) {
      expect(post.author).toBe("HirePilot AI Engineering");
      expect(post.title.length).toBeGreaterThan(15);
      expect(post.description.length).toBeGreaterThan(30);
      expect(post.sections.length).toBeGreaterThanOrEqual(3);
      expect(post.readingTimeMinutes).toBeGreaterThanOrEqual(2);
      expect(post.publishedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(getBlogPostBySlug(post.slug)).toEqual(post);
    }

    expect(getBlogPostBySlug("does-not-exist")).toBeUndefined();
  });

  it("avoids fake authors, lorem ipsum, hype slop, and fabricated adoption stats", () => {
    const text = JSON.stringify(BLOG_POSTS);
    expect(text).not.toMatch(/lorem ipsum/i);
    expect(text).not.toMatch(/\brevolutioniz(e|ing)\b/i);
    expect(text).not.toMatch(/\bgame[- ]chang(er|ing)\b/i);
    expect(text).not.toMatch(/\b10x faster\b/i);
    expect(text).not.toMatch(/\btrusted by \d+/i);
    expect(text).not.toMatch(/ai voice interview/i);
  });
});
