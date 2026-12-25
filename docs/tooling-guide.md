# HirePilot AI — Tooling, Skills, MCP & Repository Compatibility Guide

> **Audit Mode:** Read-only inspection of repository configs, `C:\Users\DELL\.gemini\config\plugins\`, `C:\Users\DELL\.gemini\config\mcp_config.json` (keys/commands only — no secrets read), local CLIs, and official GitHub/doc sources via web search. No packages were installed and no source/config files were modified.
> **Date:** 2026-12-25 | **Runtime Observed:** Node `v24.11.1`, Python `3.13.5` (system & `backend/.venv`), `pytest 8.4.2` (in `backend/.venv` only, not on global `PATH`), `docker` **not found**.

---

## 1. Existing Repo Baseline (Verified)

- **Frontend (`frontend/package.json`, `frontend/components.json`, `frontend/vitest.config.ts`)**
  - Framework: `next ^16.5.3`, `react ^19.3.1`, `react-dom ^19.3.1`, `typescript ^5.9.3`, `tailwindcss ^4.3.5` (`@tailwindcss/postcss ^4.3.5`, `tw-animate-css ^1.5.0`)
  - Already-installed UI/UX/state runtime deps: `radix-ui ^1.9.1` (unified package, 13 matches, 0 legacy `@radix-ui/*`), `class-variance-authority ^0.7.1`, `clsx ^2.1.1`, `tailwind-merge ^3.7.3`, `lucide-react ^1.94.0` (85 matches), `motion ^15.0.3` (16 `motion/react` matches, 0 `framer-motion`), `sonner ^2.0.8` (30 matches), `react-hook-form ^7.94.0`, `@hookform/resolvers ^7.0.22`, `zod ^4.6.7`, `@tanstack/react-query ^5.108.9`, `@supabase/ssr ^0.12.7`, `@supabase/supabase-js ^2.120.1`
  - Existing shadcn/ui components (`frontend/src/components/ui/` — 18 files, `style: "new-york"`, `rsc: true`, `cssVariables: true`, `iconLibrary: "lucide"`): `alert-dialog`, `avatar`, `badge`, `button`, `card`, `dialog`, `dropdown-menu`, `input`, `label`, `popover`, `scroll-area`, `select`, `separator`, `sheet`, `skeleton`, `table`, `tabs`, `tooltip`.
  - Testing/lint devDeps: `vitest ^5.1.2`, `vite ^8.4.4`, `eslint ^10.17.0`, `eslint-config-next ^16.5.3` (`vitest.config.ts` uses `environment: "node"`, 16 unit test files in `frontend/src/lib/__tests__/`). **Missing:** `@testing-library/react`, `happy-dom`/`jsdom`, `@playwright/test`, `@axe-core/playwright`.
- **Backend (`backend/requirements.txt`, `backend/pyproject.toml`, `backend/.venv`)**
  - Python `>=3.11` (`3.13.5` installed); `fastapi 0.168.3`, `uvicorn 0.58.0`, `pydantic 2.14.4`, `pydantic-settings 2.16.4`, `PyJWT 2.15.1`, `httpx 0.28.1`, `supabase 2.34.3`, `google-genai 1.75.0`, `langgraph 0.6.11`, `python-multipart`, `pypdf`, `python-docx`, `tzdata`.
  - Testing: `pytest 8.4.2`, `pytest-asyncio 0.26.0` (26 test files in `backend/tests/`). Note: `pytest` is installed in `backend/.venv\Scripts\pytest.exe`, not globally on `PATH`.
- **Project Rules (`GEMINI.md`)**
  - Mandates TDD (Red → Green → Refactor), unit + integration tests, always-on `ponytail`, and on-demand skills (`elephant-goldfish-model`, `cloudflare-security-audit`, `anthropic-official-skills` `claude-security`, `strix`, `unslop`, `frontend-design`, `shadcn/ui`, `motion`, `claude-seo`, `agent-reach`).

---

## 2. Master Matrix (Items A–R)

| ID | Tool / Repo | License | Category | Already Installed? | Antigravity Compatibility | Recommendation |
|---|---|---|---|---|---|---|
| **A** | `DietrichGebert/ponytail` | MIT | Agent Skill/Plugin | **Yes** (Antigravity plugin, 7 skills) | **Installed** (Native skill plugin) | **Use Existing** (already mandated in `GEMINI.md`) |
| **B** | `shadcn-ui/ui` (`ui.shadcn.com`) | MIT (verified via shadcn ecosystem; note: registry copies code into repo) | Runtime Dependency (source-copied) + CLI | **Yes** (`components.json`, 18 UI files, `radix-ui ^1.9.1`) | **Native** (CLI + optional `npx shadcn@latest mcp`) | **Use Existing** (add missing components selectively via CLI) |
| **C** | `heydamir/unslop` | **CC-BY-4.0** (verified local `LICENSE`) | Agent Skill/Plugin | **Yes** (Antigravity plugin, 1 skill) | **Installed** (optional Playwright/ffmpeg for snapshots) | **Use Existing** (use for 9-pass UI audits) |
| **D** | `motiondivision/motion` | Unverified in this check (open-source npm `motion`) | Runtime Dependency | **Yes** (`motion ^15.0.3`, 16 `motion/react` imports) | **Native** (React 19 compatible via `motion/react`) | **Use Existing** (subtle, `prefers-reduced-motion`-safe) |
| **E** | `nextlevelbuilder/ui-ux-pro-max-skill` | MIT | Agent Skill/Plugin | **Yes** (Antigravity plugin, 7 skills + local `stack/.mcp.json` reference) | **Installed** (local Python BM25 search) | **Use Existing** (selective lookup; defer to HirePilot palette) |
| **F** | `21st-dev/magic-mcp` (21st MCP) | ISC | MCP Server | **Partial / Legacy** (`21st` in `mcp_config.json` uses legacy `@21st-dev/magic@latest`) | **Installed (legacy proxy)** — migrate to unified `@21st-dev/cli` / `https://21st.dev/api/mcp` | **Selective** (upgrade config & key when approved; use only for selective block inspo) |
| **G** | `ui.aceternity.com` | Commercial/Custom (free components copyrighted; Pro paid license) | Skip/Not Recommended (selective copy-paste only) | **No** (0 matches) | **CLI-only / Copy-paste** (via shadcn registry `@aceternity`) | **Skip** (marketing-flash aesthetic clashes with crisp B2B SaaS; avoid Pro license cost) |
| **H** | `magicuidesign/magicui` | MIT (core); Pro paid | Skip/Not Recommended (selective marketing only) | **No** (0 matches) | **CLI-only** (shadcn registry, TW v4 + React 19 compatible) | **Selective / Skip** (only rare subtle landing accents; never inside recruiter tables/forms) |
| **I** | `darkroomengineering/lenis` | MIT | Runtime Dependency (smooth scroll) | **No** (0 matches) | **Native** (`lenis/react`, respects `prefers-reduced-motion` by default) | **Skip** (unnecessary for B2B dashboard; risk of hurting scroll feel/INP in data tables/drawers) |
| **J** | `lucide-icons/lucide` (`lucide-react`) | ISC | Runtime Dependency | **Yes** (`lucide-react ^1.94.0`, 85 matches) | **Native** | **Use Existing** (only icon library; zero emoji nav) |
| **K** | `emilkowalski/sonner` | MIT | Runtime Dependency | **Yes** (`sonner ^2.0.8`, 30 matches) | **Native** (React 19 compatible) | **Use Existing** |
| **L** | `google/elephant-goldfish-model` (EGM) | **Apache-2.0** | Agent Skill/Plugin | **Yes** (Antigravity plugin `v0.2.0`, 9 skills) | **Installed** (includes `.gemini`, `.agents`, `plugin.json`; full reviewer mode needs fresh-context subagents) | **Use Existing** (highly relevant for spec-before-code & Phase 2+ reviews) |
| **M** | `AgriciDaniel/claude-seo` | MIT | Agent Skill/Plugin | **Yes** (Antigravity plugin `v3.0.0`, 30 skills) | **Installed** (local skill pack; optional paid DataForSEO/Google APIs not needed) | **Use Existing** (public marketing routes, schema, sitemap, robots, `llms.txt`, CWV) |
| **N** | `Panniantong/Agent-Reach` | MIT | Agent Skill/Plugin + External CLI | **Skill Only** (plugin installed; **`agent-reach` CLI NOT found**) | **Partial / CLI-only** (plugin skill loads, CLI requires `uv tool install` from GitHub release) | **Selective / Skip for now** (built-in web tools + `context7` suffice unless social/video scraping is needed) |
| **O** | `cloudflare/security-audit-skill` | MIT | Security Tool (Agent Skill) | **Yes** (Antigravity plugin, 1 skill) | **Installed** (multi-phase workflow using subagents + local JSON ledgers) | **Use Existing** (mandatory before phase sign-off on auth/RBAC/tenant isolation/RAG) |
| **P** | `anthropics/claude-plugins-official` | Local plugin has **no `LICENSE` file** (upstream varies per plugin) | Agent Skill/Plugin | **Yes** (`anthropic-official-skills` plugin, 7 skills incl. `frontend-design`, `claude-security`) | **Installed** (ported skill bundle; Claude `/plugin install` syntax N/A in Antigravity) | **Use Existing** (`frontend-design` + `claude-security`, `threat-model`, `attack-surface-analysis`) |
| **Q** | `usestrix/strix` | **Apache-2.0** | Security Tool (Agent Skill + External CLI + Docker) | **Skill Only** (9 skills installed; **`strix` CLI & `docker` NOT found**) | **Partial / Needs Docker + LLM API key** (skills usable for checklists; active pentesting blocked without Docker) | **Selective** (use skills as manual OWASP/API guides now; defer active Strix CLI runs until Docker + LLM key approved) |
| **R** | Testing Stack (Vitest, RTL, Pytest, Playwright, axe-core) | MIT / Apache-2.0 | Dev/Test Tool | **Partial** (`vitest ^5.1.2` + `pytest 8.4.2` installed; RTL, DOM env, Playwright, axe-core **missing**) | **Native** (TypeScript `@playwright/test` recommended for Next.js 16) | **Use Existing + Install Missing DevDeps** (add `@testing-library/react`, `@testing-library/jest-dom`, `happy-dom`, `@playwright/test`, `@axe-core/playwright` — **no Jest**) |

---

## 3. Detailed Tool-by-Tool Verification (A–R)

### A. `DietrichGebert/ponytail`
- **Verified facts:** Open-source agent skill (MIT) enforcing minimalist senior-dev discipline ("Does it need to exist? Is it already in the codebase? Standard lib/platform first? 1 line?"). Public benchmarks report ~45–55% fewer output tokens and ~47–54% fewer lines of code while retaining safety/correctness.
- **Installed?** Yes — `C:\Users\DELL\.gemini\config\plugins\ponytail` (`LICENSE`: MIT, 7 skills: `ponytail`, `ponytail-audit`, `ponytail-debt`, `ponytail-gain`, `ponytail-help`, `ponytail-review`, `ponytail-task-to-pr`).
- **Invocation:** Already active globally via `GEMINI.md`; invoke sub-skills on-demand (e.g., `ponytail-audit`, `ponytail-review`).
- **Recommendation:** **Use Existing.**

### B. `shadcn-ui/ui` (`https://ui.shadcn.com/`)
- **Verified facts:** Copy-owned React/Tailwind component system with Tailwind CSS v4 CSS-first `@theme` support, React 19 `data-slot` primitives, and unified `radix-ui` package (replacing fragmented `@radix-ui/react-*`). Supports MCP via `npx -y shadcn@latest mcp`.
- **Installed?** Yes — `frontend/components.json` (`new-york`, `rsc: true`, Tailwind v4, `radix-ui ^1.9.1`, 18 UI files in `frontend/src/components/ui/`). Zero legacy `@radix-ui/*` imports.
- **Verified commands:** Add missing components individually, e.g., `npx shadcn@latest add command checkbox switch textarea breadcrumb pagination table chart` (run inside `frontend/` only after Phase 2 approval). Note: `npx shadcn@latest mcp` is referenced in `ui-ux-pro-max-skill/stack/.mcp.json` but not currently enabled in `mcp_config.json`.
- **Recommendation:** **Use Existing** and add only needed B2B components (e.g., `command`, `checkbox`, `switch`, `textarea`, `breadcrumb`, `pagination`, `form`).

### C. `heydamir/unslop`
- **Verified facts:** Designer-authored 9-pass UI refinement skill (audit → 5-line creative direction → spacing, color, icons, copy, typography, layout, details, visuals/motion) to eliminate generic AI aesthetics. **License verified locally as CC-BY-4.0 (Attribution 4.0 International)**, not MIT.
- **Installed?** Yes — `C:\Users\DELL\.gemini\config\plugins\unslop` (1 skill: `unslop`). Optional Playwright/ffmpeg snapshot features are not installed locally.
- **Upstream install ref (Claude Code):** `claude plugin marketplace add heydamir/unslop` / `claude plugin install unslop@heydamir` (not needed here — already installed).
- **Recommendation:** **Use Existing** during every UI redesign phase.

### D. `motiondivision/motion`
- **Verified facts:** Formerly `framer-motion`; npm package is `motion` with React 19-compatible `motion/react` import path. *(License string was not directly fetched during search; verify on npm/GitHub if legal sign-off is required.)*
- **Installed?** Yes — `motion ^15.0.3` in `frontend/package.json` with 16 `motion/react` imports and 0 legacy `framer-motion` imports.
- **Recommendation:** **Use Existing.** Wrap root/animated flows with `<MotionConfig reducedMotion="user">` and restrict to subtle 150–250ms transitions; zero flashy entrance choreography on dense recruiter tables.

### E. `nextlevelbuilder/ui-ux-pro-max-skill`
- **Verified facts:** Local searchable design-intelligence framework (MIT) using offline Python BM25 (`search.py`) over curated styles, palettes, font pairings, UX guidelines, icons, GSAP presets, chart types, and stack guides (Next.js, Tailwind, shadcn/ui).
- **Installed?** Yes — `C:\Users\DELL\.gemini\config\plugins\ui-ux-pro-max-skill` (7 skills: `banner-design`, `brand`, `design`, `design-system`, `slides`, `ui-styling`, `ui-ux-pro-max`). Also bundles a **non-active reference** `stack/.mcp.json` listing `playwright`, `chrome-devtools`, and `shadcn` MCP servers.
- **Recommendation:** **Use Existing (Selective).** Consult UX/chart/design-system rules; always enforce HirePilot AI's locked palette (`#F8FAFC`, `#101828`, `#635BFF`, `#14B8A6`) over generic preset palettes.

### F. `21st-dev/magic-mcp` (21st MCP)
- **Verified facts:** Rebranded from Magic MCP to the unified **21st MCP** (ISC license). Starting with `v0.2.0+`, the legacy `@21st-dev/magic` package is **deprecated as a standalone server** and acts strictly as a thin stdio compatibility proxy to `https://21st.dev/api/mcp`. Legacy Magic API keys were reset and replaced by keys from `https://21st.dev/mcp`.
- **Installed?** **Partial / Legacy!** `C:\Users\DELL\.gemini\config\mcp_config.json` configures server `21st` using:
  `npx -y @21st-dev/magic@latest` with env key `TWENTY_FIRST_API_KEY`.
- **Verified modern commands:**
  - CLI setup: `npx -y @21st-dev/cli@latest setup` (or `npx @21st-dev/cli@latest init --client <client>`)
  - Direct HTTP MCP config (manual alternative): `{ "url": "https://21st.dev/api/mcp", "headers": { "x-api-key": "YOUR_21ST_API_KEY" } }`
- **Recommendation:** **Selective.** Upgrade the `mcp_config.json` entry to the unified CLI/HTTP endpoint (with a fresh key from `21st.dev/mcp`) only if you want 21st.dev registry lookups; avoid copying flashy marketing components into core ATS workspaces.

### G. `https://ui.aceternity.com/`
- **Verified facts:** Copy-paste / shadcn-registry animated UI library built on `motion` + Tailwind v4. Free components exist, but site material is copyrighted by Aceternity; **Pro blocks/templates require a paid commercial license** (`ACETERNITY_PRO_TOKEN`). Supports registry setup in `components.json` (`"@aceternity": "https://ui.aceternity.com/registry/{name}.json"`).
- **Installed?** No (0 matches in repo).
- **Recommendation:** **Skip.** Overly decorative/glow-heavy aesthetic conflicts with crisp B2B SaaS / `unslop` standards, adds `motion` complexity, and Pro blocks carry commercial licensing friction.

### H. `magicuidesign/magicui`
- **Verified facts:** Open-source (MIT) animated companion library to shadcn/ui using the shadcn registry CLI, supporting Tailwind CSS v4 and React 19. Also offers a paid "Magic UI Pro" tier for landing sections.
- **Installed?** No (0 matches in repo).
- **Recommendation:** **Skip** for app workspaces (tables, forms, dashboards). At most **Selective** single-component copy on public marketing `/` if a subtle border/marquee accent genuinely improves comprehension and passes `prefers-reduced-motion` + CWV.

### I. `darkroomengineering/lenis`
- **Verified facts:** MIT-licensed lightweight smooth-scroll library (`npm install lenis`, React entry `lenis/react`). Replaces deprecated `@studio-freight/lenis`. Automatically respects `prefers-reduced-motion` (sets `lerp: 1` and instant `scrollTo()`).
- **Installed?** No (0 matches in repo).
- **Recommendation:** **Skip.** Inertial smooth scrolling hurts keyboard/trackpad precision and adds scroll-loop overhead inside multi-pane B2B SaaS layouts, drawers, and virtualized/sticky recruiter tables. Native CSS `scroll-behavior: smooth` (gated by `@media (prefers-reduced-motion: no-preference)`) suffices for marketing anchors.

### J. `lucide-icons/lucide` (`lucide-react`)
- **Verified facts:** Open-source icon toolkit (ISC license), React package `lucide-react`.
- **Installed?** Yes — `lucide-react ^1.94.0` (85 matches in `frontend/src/`), already configured in `frontend/components.json`.
- **Recommendation:** **Use Existing** as the sole icon set across nav, tables, actions, and status indicators.

### K. `emilkowalski/sonner`
- **Verified facts:** MIT-licensed toast notification library for React with React 19 support (`<Toaster />`, `toast.success()`, `toast.error()`, `toast.promise()`).
- **Installed?** Yes — `sonner ^2.0.8` (30 matches in `frontend/src/`).
- **Recommendation:** **Use Existing.**

### L. `google/elephant-goldfish-model` (EGM)
- **Verified facts:** Google-published open-source (**Apache-2.0**) **Spec-Driven Development (SDD)** plugin — explicitly marked *"Not an officially supported Google product."* Splits workflows into **Elephant** (context-rich session that brainstorms & drafts specifications before code) and **Goldfish** (stateless, zero-context reviewer subagent that audits drafts with fresh eyes to catch hidden assumptions, blind spots, and doc drift).
- **Installed?** Yes — `C:\Users\DELL\.gemini\config\plugins\elephant-goldfish-model` (`v0.2.0`, contains `.gemini/`, `.agents/`, `plugin.json`, and 9 skills: `egm`, `egm-bootstrap`, `egm-brainstorm`, `egm-draft`, `egm-drift-report`, `egm-lite`, `egm-resolve`, `egm-review`, `egm-review-loop`).
- **Antigravity compatibility:** **Installed & Compatible.** Full independent-reviewer mode leverages fresh-context subagents + artifact/repo access (both available in Antigravity).
- **Recommendation:** **Use Existing.** High relevance for HirePilot AI Phase 2+ contract drafting (especially RBAC, Candidate/Client portals, matching UI, and RAG assistant spec reviews before coding).

### M. `AgriciDaniel/claude-seo`
- **Verified facts:** Open-source (**MIT**) universal SEO audit & optimization plugin featuring 30 sub-skills and 20 sub-agent workflows: technical SEO, Core Web Vitals, Schema.org JSON-LD, sitemaps, `robots.txt` Content-Signal policies, E-E-A-T, hreflang, and GEO/AEO (`llms.txt`, AI search readiness). Optional Google/DataForSEO APIs are not required.
- **Installed?** Yes — `C:\Users\DELL\.gemini\config\plugins\claude-seo` (`v3.0.0`, all 30 skills present).
- **Recommendation:** **Use Existing** on public marketing routes (`/`, `/features`, `/solutions`, `/pricing`, `/about`, `/contact`, `/security`, `/privacy`, `/terms`, `/faq`, `/blog`) and `noindex` hygiene on private/app routes.

### N. `Panniantong/Agent-Reach`
- **Verified facts:** Open-source (**MIT**) CLI & capability layer giving coding agents read/search access to X/Twitter, Reddit, YouTube transcripts, GitHub, Bilibili, Xiaohongshu, and web pages via open-source scrapers and local cookies (`agent-reach doctor`). **Security/install warning from README:** Do **not** install `agent-reach` from PyPI (unrelated third-party package); official install is from GitHub release via `uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip && agent-reach setup`.
- **Installed?** **Skill Only** — plugin folder `C:\Users\DELL\.gemini\config\plugins\agent-reach` exists (1 skill), **but the `agent-reach` CLI is NOT installed** (`NOT FOUND` on `PATH` and `pip list`).
- **Recommendation:** **Selective / Skip installing the CLI for now.** Antigravity's built-in `search_web` + `context7` MCP already cover docs/GitHub research cleanly for HirePilot AI without introducing cookie-based scrapers or external Python binaries.

### O. `cloudflare/security-audit-skill`
- **Verified facts:** Open-source (**MIT**, Cloudflare) multi-phase codebase security audit framework coordinating subagents (reconnaissance → isolated vulnerability hunting → coverage criticism → independent verifier trying to disprove candidates) with file-based ledgers (`coverage-ledger.json`).
- **Installed?** Yes — `C:\Users\DELL\.gemini\config\plugins\cloudflare-security-audit` (1 skill: `security-audit`).
- **Recommendation:** **Use Existing** before sign-off on auth/RBAC/tenant isolation, resume file uploads, OAuth integrations, and RAG prompt-injection boundaries.

### P. `anthropics/claude-plugins-official`
- **Verified facts:** Anthropic's official first-party Claude Code plugin directory/marketplace (`.claude-plugin/marketplace.json`), hosting `frontend-design` (anti-generic UI principles) and security workflows (`claude-security`, `security-guidance`). Upstream install syntax `/plugin install <name>@anthropics-claude-plugins-official` is Claude Code–specific. *(Note: Local Antigravity folder has no `LICENSE` file; upstream terms vary by plugin.)*
- **Installed?** Yes — `C:\Users\DELL\.gemini\config\plugins\anthropic-official-skills` (7 skills: `attack-surface-analysis`, `ci-review`, `claude-security`, `frontend-design`, `hosted`, `install-cli`, `threat-model`).
- **Recommendation:** **Use Existing** (`frontend-design` alongside `unslop`; `claude-security` + `threat-model` + `attack-surface-analysis` alongside Cloudflare security audit).

### Q. `usestrix/strix`
- **Verified facts:** Open-source (**Apache-2.0**) autonomous AI penetration testing agent that validates vulnerabilities with working PoCs inside a **Kali-based Docker sandbox**. Requires **Docker running locally** AND an **LLM API key** (`STRIX_LLM`, `LLM_API_KEY`). Official CLI install: `curl -sSL https://strix.ai/install | bash` (or `pip`/`pipx`); run: `strix -n -t ./app-directory --scan-mode quick` (outputs saved to `strix_runs/`).
- **Installed?** **Skill Only** — `C:\Users\DELL\.gemini\config\plugins\strix` (9 skills: `api-security-testing`, `application-security-testing`, `ci-security-scanning-with-strix`, `find-security-vulnerabilities-in-code`, `fix-security-vulnerabilities-with-strix`, `managed-pentesting-with-strix`, `owasp-top-10-testing`, `penetration-testing-with-strix`, `web-app-penetration-testing`). **However, both `strix` CLI and `docker` are NOT installed locally.**
- **Recommendation:** **Selective.** Use the 9 installed skills immediately as OWASP Top 10 / API security review checklists. Defer active `strix` CLI dynamic pentesting until Docker Desktop and a dedicated LLM API key/budget are explicitly approved (Windows PowerShell users should use `pipx`/`pip` or WSL2 rather than `curl | bash`).

### R. Testing Stack (Vitest vs Jest, RTL, Pytest, Playwright, axe-core)
- **Verified comparison vs repo baseline:**
  - **Vitest vs Jest:** Repo already runs **`vitest ^5.1.2`** (with `vite ^8.4.4` and Node `v24.11.1`, meeting Vitest 5's Node `>=22.12.0` requirement). Vitest 5 defaults `clearMocks: true` and fails unawaited async assertions. **Do NOT install Jest** (duplicate runner, worse ESM/TW4/Vite alignment).
  - **React Testing Library + DOM env:** **Missing.** `vitest.config.ts` currently sets `environment: "node"`, so UI/component tests cannot render React components. Recommended: `npm install -D @testing-library/react @testing-library/user-event @testing-library/jest-dom happy-dom` (with `happy-dom` favored over `jsdom` for Vitest 5 speed; note RTL is for Client Components, not async RSCs).
  - **Pytest:** Already installed in `backend/.venv` (`pytest 8.4.2`, `pytest-asyncio 0.26.0`, 26 test files). Run via `backend\.venv\Scripts\pytest.exe`.
  - **Playwright (TS `@playwright/test` vs Python `pytest-playwright`):** **Missing** in both frontend and backend. For Next.js 16 + React 19, **`@playwright/test` (TypeScript)** is the native first-party choice (shared types, visual screenshots, traces, parallel runner, built-in `webServer`). Install command (when approved): `npm install -D @playwright/test && npx playwright install chromium`.
  - **axe-core:** **Missing.** Install alongside Playwright: `npm install -D @axe-core/playwright` to run automated WCAG 2.0/2.1/2.2 A/AA scans across routes, dialogs, and drawers.

---

## 4. Separation by Layer (Production Bundle Hygiene)

| Layer | Tools (Keep Strictly Here) | Never Put In |
|---|---|---|
| **Runtime Dependencies (`frontend/package.json` `dependencies`)** | `next`, `react`, `react-dom`, `radix-ui` (shadcn/ui primitives), `lucide-react`, `motion`, `sonner`, `class-variance-authority`, `clsx`, `tailwind-merge`, `react-hook-form`, `@hookform/resolvers`, `zod`, `@tanstack/react-query`, `@supabase/ssr`, `@supabase/supabase-js` | No test libs, no `strix`/`agent-reach`, no Aceternity/Lenis/MagicUI bloat |
| **Runtime Dependencies (`backend/requirements.txt`)** | `fastapi`, `uvicorn`, `pydantic`, `pydantic-settings`, `PyJWT`, `httpx`, `supabase`, `google-genai`, `langgraph`, `python-multipart`, `pypdf`, `python-docx`, `tzdata` | No scrapers (`agent-reach`), no Playwright unless Python E2E explicitly chosen |
| **Dev / Test Tools (`devDependencies` / `[dev]`)** | Existing: `vitest`, `vite`, `eslint`, `eslint-config-next`, `typescript`, `tailwindcss`, `pytest`, `pytest-asyncio`. Proposed (approval needed): `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `happy-dom`, `@playwright/test`, `@axe-core/playwright` | Production `dependencies` |
| **Agent Skills / Plugins (Local `~/.gemini/config/plugins/`)** | `ponytail`, `unslop`, `ui-ux-pro-max-skill`, `elephant-goldfish-model`, `claude-seo`, `anthropic-official-skills`, `superpowers`, `modern-web-guidance-plugin`, `gsd-*` skills | Repo `package.json` / Docker prod image |
| **MCP Servers (`mcp_config.json` / plugin MCP)** | `chrome-devtools-mcp`, `context7`, `figma`, `coderabbit`, `21st` (upgrade legacy proxy), `gemini-api-docs`, optional `shadcn` MCP | Repo runtime |
| **Security Tools (Audit / CI)** | `cloudflare-security-audit` skill, `anthropic-official-skills` (`claude-security`, `threat-model`, `attack-surface-analysis`), `strix` skills (checklist) + optional Docker-sandboxed `strix` CLI | Production containers / unapproved target URLs |
| **Skip / Do Not Install** | `jest`, `framer-motion` (duplicate of `motion`), `@radix-ui/*` (duplicate of `radix-ui`), `lenis`, `ui.aceternity.com` Pro, `magicuidesign/magicui` inside app UI, PyPI `agent-reach` (wrong package) | Anywhere in repo |

---

## 5. Other Relevant Installed Antigravity Plugins, Skills & MCP Servers

Inventory discovered across `C:\Users\DELL\.gemini\config\mcp_config.json`, `C:\Users\DELL\.gemini\config\plugins\` (27 plugins total), and `C:\Users\DELL\.gemini\antigravity\skills\`:

### User-Configured MCP Servers (`mcp_config.json`)
- **`chrome-devtools-mcp`** (`npx -y chrome-devtools-mcp@latest`): Live DOM/network/LCP/a11y/memory debugging (pairs with `chrome-devtools-plugin`, 7 skills incl. `a11y-debugging`, `debug-optimize-lcp`).
- **`figma`** (`https://mcp.figma.com/mcp`): Design-to-code, Code Connect, design inspection (pairs with `figma` plugin, 18 skills).
- **`21st`** (`npx -y @21st-dev/magic@latest`, env key `TWENTY_FIRST_API_KEY`): **Legacy compatibility proxy** — upgrade recommended if actively used.

### High-Relevance Installed Plugins / Plugin-Bundled MCPs
- **`context7`** (`v1.0.1`, MCP + 1 skill): Up-to-date library docs (Next.js 16, React 19, Tailwind v4, Vitest 5, FastAPI, LangGraph).
- **`coderabbit`** (`v1.3.4-agy`, MCP + 5 skills): Automated code review, autofix, security checks.
- **`superpowers`** (`v7.0.2-agy`, 15 skills): `test-driven-development`, `verification-before-completion`, `systematic-debugging`, `writing-plans`, `subagent-driven-development`.
- **`gemini-api`** (MCP `gemini-api-docs` + 6 skills): Official docs & RAG/embedding guidance matching backend `google-genai 1.75.0`.
- **`modern-web-guidance-plugin`** (2 skills): `modern-web-guidance`, `chrome-extensions`.
- **`graphify`** (MCP, 0 skills): Codebase graph MCP (available if needed).
- **`canva`** (MCP + 15 skills), **`gdrive`** (1 skill): Relevant only for marketing assets/docs if desired.
- **Unrelated to HirePilot AI web stack (ignore):** `android-cli-plugin`, `flutter`, `unity`, `google-home-developer`, `data-agent-kit-plugin` (44 GCP data skills), `google-cloud-developer` / `google-developer-knowledge` (only if deploying to GCP).
- **Global Antigravity Skills (`~/.gemini/antigravity/skills/`):** Full GSD workflow suite (`gsd-*`, 60+ skills including `gsd-ui-phase`, `gsd-ui-review`, `gsd-secure-phase`, `gsd-add-tests`, `gsd-verify-work`, `gsd-code-review`).
