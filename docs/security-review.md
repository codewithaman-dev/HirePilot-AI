# HirePilot AI — Security Review (Phase 12A)

> **Scope:** Read-only code & configuration security review across `backend/app/core/`, `frontend/next.config.ts`, `frontend/src/lib/auth-redirect.ts`, `frontend/src/components/marketing/json-ld.tsx`, frontend XSS/eval sinks, tracked files, and production npm dependencies (`npm audit --omit=dev`).
> **Date:** 2026-12-26 | **Note:** Dynamic penetration testing (Strix CLI) was **not** executed (see §6).

---

## 1. Authentication, RBAC & Tenant Isolation

- **JWT Verification (`backend/app/core/security.py`)**
  - Supports Supabase symmetric (`HS256`/`HS384`/`HS512` with pinned algorithms) and asymmetric JWKS (`RS256`/`RS384`/`RS512`/`ES256`/`ES384`/`EdDSA`) verification via `PyJWKClient` (`timeout=5s`).
  - `verify_supabase_jwt_async()` offloads blocking JWKS network calls to a worker thread.
  - `get_current_user()` loads `profiles` including `is_super_admin` and `account_status`; `require_super_admin()` enforces Super Admin access strictly server-side (not just UI hiding).
- **RBAC (`backend/app/core/permissions.py`)**
  - Centralized 5-role `ROLE_PERMISSION_MATRIX`: `owner`, `admin`, `recruiter`, `hiring_manager`, `viewer`, with granular `Resource` / `Action` checks (`transfer_ownership`, `manage_owners`, etc.) enforced via `require_permission()` and `require_roles()`.
- **Tenant Isolation & RLS (`backend/app/core/security.py`, `docs/database-schema.md`)**
  - Explicit `ensure_organization_access()` / `ensure_tenant_access()` guards in backend services/routes.
  - **21 RLS-enabled public tables** in Supabase PostgreSQL (plus `service_role`-only Google Calendar OAuth token tables).
  - Lightweight `GET /api/v1/dashboard/counts` uses caller JWT (`get_current_user`), strict `organization_id` filter, and count-only queries (`select=id`, zero record dumps).

## 2. Secrets, Cryptography & API Guardrails

- **Tracked `.env` check (`git ls-files | Select-String "\.env"`):** Only `.env.example` is tracked; `.env` and `.env.local` are excluded via `.gitignore`.
- **OAuth Token Encryption (`backend/app/core/crypto.py`):** Uses symmetric **Fernet** encryption keyed by `TOKEN_ENCRYPTION_KEY` (32-byte URL-safe base64); fails closed (`CryptoError`) on missing/empty/corrupted keys or ciphertext.
- **CORS & Upload Config (`backend/app/core/config.py`):** Explicitly rejects `CORS_ORIGINS` containing `*` when `allow_credentials=True`. `MAX_UPLOAD_MB` defaults to `10` (bounded `1–50`).
- **Rate Limiting (`backend/app/core/rate_limit.py`):** `RateLimitMiddleware` implements bounded in-memory sliding-window limiting (`120 req/min` general, `30 req/min` expensive AI routes), returning HTTP `429` with `Retry-After`.
  - *Production note:* In-memory per-process state resets on restart and does not coordinate across replicas; pair with edge/Redis rate limiting for multi-instance production scaling.
- **File Upload & Prompt-Injection Boundaries (`backend/app/core/security.py`):** Provides `sanitize_filename()`, `validate_resume_upload()`, `strip_prompt_delimiters()`, and `sanitize_untrusted_resume_text()`.

## 3. Frontend Security Controls (XSS, Open Redirect, Headers)

- **XSS & Dynamic Eval Audit (`frontend/src/`):**
  - **0** `eval()` or `new Function()` calls found.
  - **1** `dangerouslySetInnerHTML` sink across the entire frontend: `components/marketing/json-ld.tsx:22`, strictly routed through `serializeJsonLd()` which escapes `<`, `>`, `&`, `\u2028`, and `\u2029` (unit-tested in `marketing.test.tsx`).
  - Assistant chat (`components/assistant/chat-message-list.tsx`) renders React nodes only (zero `dangerouslySetInnerHTML`).
- **Open-Redirect Protection (`frontend/src/lib/auth-redirect.ts`):**
  - `resolveSafeRedirectPath()` rejects ASCII control characters (`\x00-\x1f\x7f`), protocol-relative (`//`), backslash (`/\`), cross-origin URLs, and `/auth/callback` loops. Unit-tested in `phase1.test.ts` and `phase2_tdd.test.ts`.
- **HTTP Security & Indexing Headers (`frontend/next.config.ts`):**
  - Global `/(.*)` headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `X-DNS-Prefetch-Control: on`.
  - `X-Robots-Tag: noindex, nofollow` applied to 24 private/auth/admin/portal/API route prefixes (unit-tested in `seo_noindex.test.ts` and live-verified 9/9 in Playwright).
  - Public marketing routes (`/`, `/features`, `/solutions`, `/security`, `/about`, `/faq`, `/privacy`, `/terms`, `/pricing`, `/contact`) are explicitly unblocked by `X-Robots-Tag`.
  - *Production note:* Add `Strict-Transport-Security` (HSTS) and a nonce/hash-based `Content-Security-Policy` (CSP) at the production reverse proxy / CDN edge after verifying Next.js hydration and Supabase/OAuth origins.

## 4. Dependency Vulnerability Audit

- **Frontend (`npm audit --omit=dev` in `frontend/`):**
  - Output: **`found 0 vulnerabilities`**.
- **Backend (Python):**
  - `pip-audit` was **not** installed/executed in this session. Recommended before production release (e.g., add `pip-audit` to CI).

## 5. Phase 12A Hygiene Cleanup Completed

- `frontend/src/components/layout/top-nav.tsx`: bumped last 2 `text-[11px]` classes (notification badge & avatar fallback) to `text-xs`.
- `frontend/src/app/global-error.tsx`: replaced raw hex classes (`#F8FAFC`, `#101828`, `#667085`, `#635BFF`, `#5249F5`) with semantic tokens (`bg-background`, `text-foreground`, `text-muted-foreground`, `bg-hp-accent`, `hover:bg-hp-accent-hover`, `bg-hp-error-soft`, `text-hp-error-text`) and mobile-friendly `h-10 md:h-9` button.
- `frontend/src/app/loading.tsx`: replaced `#F8FAFC` / `#E2E8F0` with `bg-background` / `border-border`.
- Left `manifest.ts`, `opengraph-image.tsx`, `approvals-api.ts`, and `interviews-api.ts` hex strings intact as required static/data color constants.

## 6. Known Gaps & Recommended Pre-Production Actions

| Priority | Item | Status / Note |
|---|---|---|
| Medium | Active dynamic pentest (**Strix CLI**) | **Not run** — neither `strix` CLI nor `docker` is installed locally, and no LLM API key/budget was approved for active scans. Run against a staging URL once Docker + budget are approved. |
| Medium | Distributed rate limiting | In-memory `RateLimitMiddleware` is single-process only; back with Redis or edge WAF before horizontal scaling. |
| Medium | Edge CSP & HSTS headers | Configure `Strict-Transport-Security` and `Content-Security-Policy` at the production proxy/CDN. |
| Low | Python dependency scan | Run `pip-audit` against `backend/requirements.txt` in CI alongside `npm audit --omit=dev`. |
| Low | Live multi-tenant RLS integration check | Re-verify cross-tenant access denial against a live Supabase staging project with seeded demo orgs. |
