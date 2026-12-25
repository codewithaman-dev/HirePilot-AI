# HirePilot AI — Engineering, Plugin & Phase Gate Standards

Follow these rules across every phase of HirePilot AI (keeping rule overhead minimal via progressive disclosure):

## 1. Mandatory Testing & Phase Gates
Whenever implementing, reviewing, or completing any phase, all three practices are mandatory across both the new phase and all previously completed phases (regression coverage):
1. **Test-Driven Development (TDD)**: Write failing tests first (RED), verify expected failure, implement the minimal fix/feature (GREEN), then refactor cleanly while staying green.
2. **Unit Testing**: Maintain and pass backend `pytest` unit tests (`app/core`, `app/schemas`, `app/services`, extractors, parsers, agents, RAG, RBAC guards) and frontend `vitest` unit tests (validation, schemas, helpers, API wrappers).
3. **Integration Testing**: Maintain and pass full API/UI integration tests (FastAPI `TestClient` route + RBAC + tenant-isolation + storage/DB checks, live AI/DB verification where configured, Next.js `npm run typecheck`, `npm run lint`, and `npm run build`) before declaring any phase complete.

## 2. Token Efficiency (`ponytail`) — Always Active
- Follow `ponytail` (`https://github.com/DietrichGebert/ponytail.git`) on every turn: minimize token usage, avoid speculative re-reads or whole-file reads, locate lines with search first (`Select-String`), inspect targeted line ranges, avoid over-engineering/YAGNI abstractions, and keep diffs/responses concise.

## 3. Active Plugin & Quality Standards (Load Skills On-Demand)
Activate the corresponding installed skills before specialized work in each phase:
- **Planning & Spec Review (`elephant-goldfish-model` / `egm`)** (`https://github.com/google/elephant-goldfish-model.git`): Draft clear contracts/specs first and use fresh-context review (`research`/verifier subagents) to expose gaps before coding complex modules.
- **Security & Performance Audits (`cloudflare-security-audit` + `anthropic-official-skills` `claude-security` + `strix`)** (`https://github.com/cloudflare/security-audit-skill.git`, `https://github.com/anthropics/claude-plugins-official.git`, `https://github.com/usestrix/strix.git`): Audit auth, RBAC, tenant isolation, OWASP Top 10 / API security, prompt-injection boundaries, input/file/URL validation, rate/memory bounds, and N+1/query performance before phase sign-off.
- **UI/UX Craft (`unslop` + `frontend-design` + `shadcn/ui` + `motion`)** (`https://github.com/heydamir/unslop.git`, `https://github.com/shadcn-ui/ui.git`, `https://github.com/motiondivision/motion.git`): Build crisp B2B SaaS UI (`#101828`, `#1D2939`, `#635BFF`, `#14B8A6`, `#F8FAFC`) using reusable shadcn/ui components and subtle `motion/react` transitions; zero generic gradients, emoji nav, or AI slop.
- **SEO, Metadata & Web Vitals (`claude-seo`)** (`https://github.com/AgriciDaniel/claude-seo.git`): Apply technical SEO, Next.js metadata/robots/sitemap hygiene, structured headings, semantic HTML, accessibility, and Core Web Vitals optimization across public/app routes.
- **Web & Repo Research (`agent-reach`)** (`https://github.com/Panniantong/Agent-Reach.git`): Use `agent-reach` alongside built-in web tools when external docs, GitHub issues, or web content require structured extraction.
