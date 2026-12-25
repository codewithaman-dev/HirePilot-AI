# HirePilot AI — Candidate Portal, Client Portal & Stripe Billing Specification

> **Status:** Design Specification (EGM Goldfish-ready — **NOT implemented yet**). Requires explicit decisions in §4 before writing migrations or application code.
> **Baseline:** Preserves existing 21 RLS-enabled workspace tables, 5-role RBAC (`owner`, `admin`, `recruiter`, `hiring_manager`, `viewer`), and `X-Robots-Tag: noindex, nofollow` defaults.

---

## 1. Candidate Portal (`/portal/**`)

### Goal
Allow invited candidates to view **only their own** application status, interview schedule, and uploaded resumes — zero access to internal notes, rubric scores, AI evaluations, other candidates, or organization data.

### Role & Identity Model
- Add `candidate` as a **distinct portal identity** (do NOT overload recruiter `organization_members.role` unless explicitly isolated from workspace routes and `ROLE_PERMISSION_MATRIX`).
- Recommended: dedicated link table `public.candidate_portal_accounts (id uuid pk, user_id uuid unique not null references auth.users, organization_id uuid not null, candidate_id uuid not null unique, invited_by uuid, status text check (status in ('active','revoked')), created_at timestamptz)`.

### Database Tables & RLS (Additive Migration `012_candidate_portal.sql`)
- `public.candidate_portal_accounts` — RLS enabled; candidate `SELECT` own row (`user_id = auth.uid() AND status = 'active'`); org `owner`/`admin`/`recruiter` `SELECT`/`INSERT`/`UPDATE` within own `organization_id`.
- `public.candidate_portal_events` (optional read-only timeline) — sanitized status milestones (`applied`, `screening`, `interview_scheduled`, `offer`, `closed`) distinct from internal `audit_logs` and internal `pipeline_stage` notes.
- **Strict column-level projection:** Candidates MUST NOT read `candidates.internal_notes`, `job_matches.*`, `approval_requests.*`, `agent_runs.*`, or raw `audit_logs`. Expose via dedicated FastAPI DTOs only.
- **Resume access:** Short-lived (`<= 300s`) signed Supabase Storage URL generated server-side only after verifying `candidate_portal_accounts.candidate_id == resume.candidate_id`.

### API Endpoints & Frontend Routes
- Backend (`backend/app/api/v1/routes/portal.py`, `require_candidate_portal_user`):
  - `POST /api/v1/candidates/{candidate_id}/portal-invite` (recruiter/admin only; creates Supabase magic-link/invite + audit event)
  - `GET /api/v1/portal/me` (profile + org display name + active status)
  - `GET /api/v1/portal/applications` (sanitized stage timeline per job)
  - `GET /api/v1/portal/interviews` (own upcoming/past interviews, excluding interviewer private feedback)
  - `GET /api/v1/portal/resumes/{resume_id}/download` (short-lived signed URL)
- Frontend (under `frontend/src/app/portal/`, `noindex, nofollow` already covered by `next.config.ts`):
  - `/portal` (status dashboard), `/portal/interviews`, `/portal/documents`, `/portal/profile`
  - Guard in `auth-redirect.ts`: `candidate` users redirected away from `/dashboard`, `/candidates`, `/admin`, etc.

### Failure Modes & Security Checks
- Revoked portal account must receive `403` on all `/api/v1/portal/*` calls immediately.
- Candidate uploading a replacement resume must pass existing `validate_resume_upload()` (`MAX_UPLOAD_MB`, MIME/magic checks) and trigger audit log entry.
- Zero cross-candidate IDOR: every endpoint derives `candidate_id` from server-verified `candidate_portal_accounts`, never trusting client query/path `candidate_id`.

---

## 2. Client Portal (`/client/**`)

### Goal
Allow external hiring clients (staffing agency clients) to review **explicitly shared** candidate shortlists, view redacted candidate profiles/resumes, and submit structured accept/reject/interview-request feedback without entering the recruiter workspace.

### Role & Sharing Model
- Recommended:
  - `public.client_accounts (id uuid pk, organization_id uuid not null, user_id uuid not null references auth.users, company_name text not null, contact_email text not null, status text check (status in ('active','revoked')), created_at timestamptz, unique(organization_id, user_id))`
  - `public.client_shortlists (id uuid pk, organization_id uuid not null, job_id uuid not null, client_account_id uuid not null, title text not null, expires_at timestamptz, status text check (status in ('active','expired','revoked')), created_by uuid not null, created_at timestamptz)`
  - `public.client_shortlist_items (id uuid pk, organization_id uuid not null, shortlist_id uuid not null, candidate_id uuid not null, share_resume boolean not null default false, redacted_summary text, unique(shortlist_id, candidate_id))`
  - `public.client_feedback (id uuid pk, organization_id uuid not null, shortlist_item_id uuid not null, client_account_id uuid not null, decision text check (decision in ('interested','request_interview','pass')), comment text check (char_length(comment) <= 2000), created_at timestamptz)`
- **RLS (Additive Migration `013_client_portal.sql`):**
  - Every table has RLS enabled.
  - Client `SELECT` only where `client_account_id` belongs to `auth.uid()`, account `status = 'active'`, and shortlist `status = 'active' AND (expires_at IS NULL OR expires_at > now())`.
  - Client `INSERT` only on `client_feedback` for items in their active shortlist; `UPDATE`/`DELETE` denied.
  - Org `owner`/`admin`/`recruiter` manage shortlists & read feedback inside own `organization_id`.

### API Endpoints & Frontend Routes
- Backend (`backend/app/api/v1/routes/client_portal.py`):
  - Recruiter/Admin: `POST/GET /api/v1/client-shortlists`, `PATCH /api/v1/client-shortlists/{id}/revoke`
  - Client (`require_client_user`): `GET /api/v1/client/shortlists`, `GET /api/v1/client/shortlists/{id}`, `GET /api/v1/client/items/{item_id}/resume` (signed URL `<= 300s`, ONLY when `share_resume = true`), `POST /api/v1/client/items/{item_id}/feedback` (triggers notification/audit log for recruiter)
- Frontend (under `frontend/src/app/client/`, `noindex, nofollow` already covered by `next.config.ts`):
  - `/client` (shared shortlists), `/client/shortlists/[id]` (candidate cards + structured feedback drawer)

### Security Checks & Open Risks
- **Mandatory redaction:** Exclude candidate email/phone/compensation/internal notes unless explicitly allowed by a future org toggle; never leak internal AI match prompts or raw resume chunks.
- Expired or revoked shortlists return `404`/`403` cleanly without leaking shortlist metadata.

---

## 3. Stripe Billing & Entitlements

### Goal
Replace illustrative `/pricing` plans with live subscription billing, webhook-synchronized entitlements, and server-side plan enforcement (seats, active jobs, monthly AI parsing/matching runs).

### Database Tables & RLS (Additive Migration `014_billing.sql`)
- `public.billing_plans (id text pk, stripe_price_id text unique not null, name text not null, monthly_price_cents int not null, max_seats int not null, max_active_jobs int not null, max_ai_runs_per_month int not null, is_active boolean default true)` — public `SELECT` for active plans; writes `service_role` only.
- `public.organization_subscriptions (organization_id uuid pk, stripe_customer_id text unique, stripe_subscription_id text unique, plan_id text references billing_plans(id), status text not null, current_period_end timestamptz, cancel_at_period_end boolean default false, updated_at timestamptz)` — RLS enabled; org `owner`/`admin` `SELECT` own row only; **all mutations `service_role` only (via verified webhook)**.
- `public.billing_webhook_events (stripe_event_id text pk, event_type text not null, processed_at timestamptz not null default now())` — RLS enabled, `service_role` only (**idempotency ledger** preventing duplicate replay processing).

### API Endpoints & Security Contract
- `POST /api/v1/billing/checkout` (`owner` only): validates `plan_id` against `billing_plans` (never trusts client price amounts!), creates Stripe Checkout Session with `metadata.organization_id`, returns hosted URL (zero card data touches HirePilot servers — **PCI SAQ-A**).
- `POST /api/v1/billing/portal` (`owner` only): returns Stripe Customer Portal session URL.
- `GET /api/v1/billing/subscription` (`owner`/`admin`): returns current plan, status, renewal date, and current usage vs limits.
- `POST /api/v1/webhooks/stripe` (**unauthenticated**, raw body required!):
  1. Verify `Stripe-Signature` header via `stripe.Webhook.construct_event(raw_body, sig, STRIPE_WEBHOOK_SECRET)` — reject `400` on invalid signature.
  2. Insert `stripe_event_id` into `billing_webhook_events` (`ON CONFLICT DO NOTHING` / check row); if already exists, return `200` immediately (idempotent).
  3. Handle `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`.
  4. Write sanitized event to `audit_logs` (zero raw card/bank payloads).
- **Entitlement enforcement (server-side):** Add `require_entitlement(metric)` dependency checking `organization_subscriptions` + usage counts before inviting members, creating jobs, or running AI parse/match endpoints; return `402` (`plan_limit_exceeded`) with upgrade link.

### Frontend Routes & Config
- Update `/pricing` from `isIllustrative: true` to read live `billing_plans` once seeded.
- Add Billing tab in `/settings` (owner/admin only: current plan, usage bars, upgrade CTA, Stripe Customer Portal link).
- New backend env vars (never `NEXT_PUBLIC_*`): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_SUCCESS_URL`, `STRIPE_CANCEL_URL`.

---

## 4. Decisions Needed Before Implementation

1. **Candidate identity:** Magic-link / invite-only Supabase auth accounts (`candidate_portal_accounts`), or tokenless signed magic links with expiring session?
2. **Client redaction policy:** Hide candidate contact info (email/phone) by default on shared shortlists (recommended), or allow per-shortlist toggle?
3. **Stripe plan pricing & limits:** Confirm final plan names, `monthly_price_cents`, `max_seats`, `max_active_jobs`, `max_ai_runs_per_month`, and free-tier/trial duration before seeding `billing_plans`.
4. **Migration ordering:** Note `011_contact_submissions.sql` is in flight; confirm numbering `012` / `013` / `014` and staging Supabase push workflow before coding.
5. **Email delivery provider:** Select transactional email provider (Supabase Auth SMTP / Resend / Postmark) for candidate/client invites and recruiter feedback alerts.
