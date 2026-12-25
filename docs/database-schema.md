# HirePilot AI Database Schema

Defined in [../supabase/migrations/001_initial_schema.sql](../supabase/migrations/001_initial_schema.sql) and extended incrementally through `002_phase2_auth_onboarding_roles.sql`, `003_phase2_rls_hardening.sql`, `004_phase3_resume_parsing.sql`, `005_phase4_jobs_matching.sql`, `006_phase5_rag_assistant.sql`, `007_phase7_interviews_approvals.sql`, `008_phase8_eval_monitoring.sql`, `009_phase11_super_admin.sql`, and `010_phase12_google_calendar_oauth.sql` for Supabase PostgreSQL 15+ with `pgcrypto` and `pgvector`.

## Extensions

- `pgcrypto` — `gen_random_uuid()` primary key generation.
- `vector` — `vector(768)` embeddings and HNSW cosine similarity indexing (`vector_cosine_ops`).

## Tables (21 Public Tables, All with RLS Enabled)

### Tenancy & Identity

1. **`public.organizations`**
   - `id` (UUID PK), `name`, `slug` (unique), `organization_type`, `team_size`, `status` (`active` | `suspended`, default `'active'`, added in `009`), `created_at`, `updated_at`.
2. **`public.profiles`**
   - `id` (UUID PK -> `auth.users(id)`), `email`, `full_name`, `avatar_url`, `role_in_organization`, `onboarding_completed` (`boolean`, default `false`), `onboarding_completed_at`, `default_organization_id` (-> `organizations(id)`), `is_super_admin` (`boolean`, default `false`, added in `009`), `account_status` (`active` | `suspended`, default `'active'`, added in `009`), `last_active_at` (`timestamptz`, added in `009`), `created_at`, `updated_at`.
3. **`public.organization_members`**
   - `id` (UUID PK), `organization_id` (-> `organizations(id)`), `user_id` (-> `auth.users(id)`), `role` (`owner` | `admin` | `recruiter` | `hiring_manager` | `viewer`), `status` (`active` | `invited` | `suspended`), `created_at`, `updated_at`.
   - Unique constraint: `(organization_id, user_id)`.

### Talent & Vector Retrieval

4. **`public.candidates`**
   - `id` (UUID PK), `organization_id`, `full_name`, `email`, `phone`, `location`, `current_title`, `years_experience`, `pipeline_stage` (`new` | `parsed` | `matched` | `interviewing` | `offer` | `hired` | `rejected`, default `'new'`), `skills` (JSONB), `education` (JSONB), `work_history` (JSONB), `projects` (JSONB), `certifications` (JSONB), `linkedin_url`, `github_url`, `portfolio_url`, `field_confidence` (JSONB), `extraction_notes` (JSONB), `summary`, `source`, `created_by`, `created_at`, `updated_at`.
   - Indexes: `idx_candidates_org_stage` on `(organization_id, pipeline_stage)`, `idx_candidates_org_skills_gin` (`GIN (skills)`), `idx_candidates_org_name` on `(organization_id, lower(full_name))`.
   - **Fairness constraint**: Intentionally excludes protected/sensitive personal attributes from storage and scoring.
5. **`public.resumes`**
   - `id` (UUID PK), `organization_id`, `candidate_id` (-> `candidates(id)`), `storage_bucket`, `storage_path`, `file_name`, `mime_type`, `file_size_bytes`, `sha256_hash`, `parse_status` (`pending` | `processing` | `parsed` | `failed`), `raw_text`, `extracted_json` (JSONB), `prompt_injection_flags` (JSONB), `error_message`, `error_code`, `extraction_method` (`pypdf` | `python_docx` | `ocr` | `none`), `is_scanned` (`boolean`, default `false`), `ocr_attempted` (`boolean`, default `false`), `ocr_status` (`not_needed` | `succeeded` | `unavailable` | `failed`), `page_count`, `char_count`, `confidence_score` (`numeric(4,3)`, `0..1`), `processing_started_at`, `processing_completed_at`, `retry_count` (`integer`, default `0`), `rag_status` (`not_indexed` | `indexing` | `indexed` | `failed`, default `'not_indexed'`, added in `006`), `rag_chunk_count` (`integer`, default `0`, added in `006`), `rag_indexed_at` (added in `006`), `rag_embedding_model` (added in `006`), `rag_embedding_dimensions` (added in `006`), `rag_error` (added in `006`), `uploaded_by`, `created_at`, `updated_at`.
   - Indexes: `idx_resumes_org_status_created` on `(organization_id, parse_status, created_at desc)`, `idx_resumes_org_created` on `(organization_id, created_at desc)` (in addition to `idx_resumes_org_id`, `idx_resumes_org_candidate`, `idx_resumes_org_hash`).
6. **`public.resume_chunks`**
   - `id` (UUID PK), `organization_id`, `resume_id` (-> `resumes(id)`), `candidate_id` (-> `candidates(id)`), `chunk_index`, `content`, `embedding` (`vector(768)`), `metadata` (JSONB), `embedding_model` (added in `006`), `embedding_dimensions` (added in `006`), `token_count` (added in `006`), `content_hash` (added in `006`), `created_at`, `updated_at` (added in `006`).
   - Unique constraint: `(resume_id, chunk_index)`.
   - Indexes: `idx_resume_chunks_embedding_hnsw` (`USING hnsw (embedding vector_cosine_ops)`), `idx_resume_chunks_org_resume`, `idx_resume_chunks_embedding_model`.

### Jobs, Matching & Scheduling

7. **`public.jobs`**
   - `id` (UUID PK), `organization_id`, `title`, `department`, `location`, `employment_type`, `description_text`, `requirements_json` (JSONB), `rubric_json` (JSONB), `required_skills` (JSONB), `preferred_skills` (JSONB), `minimum_experience` (`numeric(4,1)`, `0..60`), `education_requirements` (JSONB), `responsibilities` (JSONB), `scoring_weights` (JSONB), `ai_analyzed_at`, `status` (`draft` | `open` | `paused` | `closed` | `archived`), `created_by`, `created_at`, `updated_at`.
   - Indexes: `idx_jobs_org_created` on `(organization_id, created_at desc)`, `idx_jobs_org_required_skills_gin` (`GIN (required_skills)`), `idx_jobs_org_preferred_skills_gin` (`GIN (preferred_skills)`) (in addition to `idx_jobs_org_id`, `idx_jobs_org_status`).
8. **`public.candidate_job_matches`**
   - `id` (UUID PK), `organization_id`, `job_id` (-> `jobs(id)`), `candidate_id` (-> `candidates(id)`), `overall_score` (`numeric(5,2)`, 0..100), `scoring_version` (default `'v1.0'`), `rubric_breakdown` (JSONB), `evidence_citations` (JSONB), `required_skills_matched` (JSONB), `missing_required_skills` (JSONB), `preferred_skills_matched` (JSONB), `experience_evidence` (JSONB), `strengths` (JSONB), `gaps` (JSONB), `explanation`, `limitations`, `semantic_similarity` (`numeric(5,4)`, `0..1`), `weights_snapshot` (JSONB), `model_version`, `matched_at`, `created_by`, `created_at`, `updated_at`.
   - Unique constraint: `uq_candidate_job_matches_org_job_cand` on `(organization_id, job_id, candidate_id)` for idempotent match refreshes.
   - Index: `idx_candidate_job_matches_org_job_matched` on `(organization_id, job_id, matched_at desc)` (in addition to `idx_candidate_job_matches_org_id`, `idx_candidate_job_matches_org_job_score`, `idx_candidate_job_matches_org_candidate`).
9. **`public.approval_requests`**
   - `id` (UUID PK), `organization_id`, `action_type`, `target_entity_type`, `target_entity_id`, `job_id`, `recipient`, `proposed_start`, `proposed_end`, `expires_at`, `payload_hash`, `payload` (JSONB), `rationale`, `status` (`pending` | `approved` | `rejected` | `executed` | `cancelled` | `expired` | `failed`), `requested_by`, `reviewed_by`, `reviewed_at`, `review_notes`, `execution_result` (JSONB), `execution_error`, `executed_at`, `created_at`, `updated_at`.
   - Index: `idx_approval_requests_org_status_expires` on `(organization_id, status, expires_at)`.
10. **`public.interview_events`**
    - `id` (UUID PK), `organization_id`, `candidate_id` (-> `candidates(id)`), `job_id` (-> `jobs(id)`), `approval_request_id` (-> `approval_requests(id)`), `scheduled_start`, `scheduled_end`, `timezone` (default `'UTC'`), `interview_type`, `interviewer_name`, `interviewer_email`, `meeting_link`, `calendar_provider` (default `'demo_calendar'`), `external_event_id`, `external_event_url`, `is_demo_event` (`boolean`, default `true`), `status` (`scheduled` | `completed` | `cancelled` | `rescheduled` | `no_show`), `notes`, `created_by`, `created_at`, `updated_at`.
    - Check constraint: `scheduled_end > scheduled_start`.
    - Index: `idx_interview_events_org_window` on `(organization_id, scheduled_start, scheduled_end)`.

### AI Observability, Evaluation & Audit

11. **`public.agent_runs`**
    - `id` (UUID PK), `organization_id`, `user_id`, `workflow_name`, `input_summary`, `output_summary`, `status` (`running` | `completed` | `failed` | `awaiting_approval` | `cancelled`), `latency_ms`, `token_usage` (JSONB), `estimated_cost_usd` (`numeric(10,6)`), `error_message`, `created_at`, `updated_at`.
12. **`public.agent_tool_logs`**
    - `id` (UUID PK), `organization_id`, `agent_run_id` (-> `agent_runs(id)`), `tool_name`, `tool_input` (JSONB), `tool_output` (JSONB), `status` (`running` | `completed` | `failed` | `blocked` | `awaiting_approval`), `requires_approval` (boolean), `approval_request_id` (-> `approval_requests(id)`), `duration_ms`, `created_at`.
13. **`public.evaluation_runs`**
    - `id` (UUID PK), `organization_id`, `suite_name`, `model_name`, `status` (default `'completed'`), `metrics` (JSONB), `pass_rate` (`numeric(5,2)`), `total_cases`, `passed_cases`, `latency_ms`, `token_usage` (JSONB), `estimated_cost_usd` (`numeric(10,6)`), `telemetry_available` (`boolean`, default `false`), `report_summary`, `created_by`, `created_at`.
14. **`public.evaluation_cases`**
    - `id` (UUID PK), `organization_id`, `evaluation_run_id` (-> `evaluation_runs(id)`), `case_name`, `category`, `input_payload` (JSONB), `expected_output` (JSONB), `actual_output` (JSONB), `score` (`numeric(5,2)`), `passed` (boolean), `latency_ms`, `notes`, `created_at`.
    - Index: `idx_evaluation_cases_org_run_category` on `(organization_id, evaluation_run_id, category)`.
15. **`public.audit_logs`**
    - `id` (UUID PK), `organization_id`, `actor_id`, `actor_type` (`user` | `agent` | `system`), `action`, `entity_type`, `entity_id`, `details` (JSONB), `created_at`.
    - **Locked down under RLS**: `authenticated` org members have `SELECT` access only; all inserts/writes happen via backend `service_role` or `SECURITY DEFINER` RPCs.

### RAG Assistant (`006_phase5_rag_assistant.sql`)

16. **`public.assistant_conversations`**
    - `id` (UUID PK), `organization_id` (-> `organizations(id)` cascade), `user_id` (-> `auth.users(id)` cascade), `title` (default `'New chat'`, trimmed length `1..200`), `context_candidate_id` (-> `candidates(id)` set null), `context_job_id` (-> `jobs(id)` set null), `created_at`, `updated_at`.
    - Index: `idx_assistant_conversations_org_user_updated` on `(organization_id, user_id, updated_at desc)`.
    - Trigger: `trg_assistant_conversations_updated_at`.
17. **`public.assistant_messages`**
    - `id` (UUID PK), `conversation_id` (-> `assistant_conversations(id)` cascade), `organization_id` (-> `organizations(id)` cascade), `role` (`user` | `assistant` | `system`), `content`, `citations` (JSONB, default `'[]'`), `retrieved_chunks_count` (`integer`, default `0`), `evidence_status` (`grounded` | `partial` | `insufficient_evidence` | `error` | null), `model_version`, `embedding_model`, `metadata` (JSONB, default `'{}'`), `created_at`.
    - Indexes: `idx_assistant_messages_conversation_created` on `(conversation_id, created_at asc)`, `idx_assistant_messages_org_created` on `(organization_id, created_at desc)`.

### Platform Super Admin (`009_phase11_super_admin.sql`)

18. **`public.platform_audit_logs`**
    - `id` (UUID PK), `organization_id` (-> `organizations(id)` set null), `actor_id`, `actor_email`, `action`, `target_type`, `target_id`, `outcome` (`success` | `failure` | `denied`, default `'success'`), `details` (JSONB, default `'{}'`), `created_at`.
    - Indexes: `idx_platform_audit_logs_created`, `idx_platform_audit_logs_action`, `idx_platform_audit_logs_org_created`.
19. **`public.platform_settings`** (singleton row `id = 'default'`)
    - `id` (text PK, `check (id = 'default')`), `platform_name` (default `'HirePilot AI'`), `branding_subtitle` (default `'Talent Operations'`), `maintenance_mode` (`boolean`, default `false`), `feature_flags` (JSONB, defaults `rag_assistant`, `ai_matching`, `interview_scheduling`, `evaluations` to `true`), `updated_by`, `updated_at`.

### External Integrations (`010_phase12_google_calendar_oauth.sql`)

20. **`public.calendar_connections`**
    - `id` (UUID PK), `organization_id` (-> `organizations(id)` cascade), `provider` (`'google_calendar'`), `connected_by` (-> `profiles(id)` set null), `calendar_id` (default `'primary'`), `calendar_email`, `encrypted_access_token`, `encrypted_refresh_token`, `token_expires_at`, `scopes` (`text[]`, default `'{}'`), `status` (`active` | `revoked` | `error`, default `'active'`), `last_error`, `created_at`, `updated_at`.
    - Unique constraint: `(organization_id, provider)`. Index: `idx_calendar_connections_org`. Trigger: `trg_calendar_connections_updated_at`.
21. **`public.calendar_oauth_states`**
    - `state_hash` (text PK), `organization_id` (-> `organizations(id)` cascade), `user_id` (-> `profiles(id)` cascade), `expires_at`, `created_at`.
    - Index: `idx_calendar_oauth_states_expires`.

## Role-Based RLS & SQL Functions

### Helper Functions (`SECURITY DEFINER`, `set search_path = public`, `REVOKE ... FROM public, anon`)

- `public.user_organization_ids()` — returns active `organization_id`s for `auth.uid()`.
- `public.is_org_member(p_organization_id uuid)` — true when `auth.uid()` is an active member of `p_organization_id`.
- `public.has_org_role(p_organization_id uuid, p_roles text[])` — true when `auth.uid()` is an active member of `p_organization_id` with a role in `p_roles`.
- `public.is_org_admin(p_organization_id uuid)` — delegates to `has_org_role(p_organization_id, array['owner', 'admin'])`.
- `public.is_org_owner(p_organization_id uuid)` — delegates to `has_org_role(p_organization_id, array['owner'])`.
- `public.can_write_org_data(p_organization_id uuid)` — delegates to `has_org_role(p_organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager'])`.
- `public.is_org_admin_or_recruiter(p_organization_id uuid)` — delegates to `has_org_role(p_organization_id, array['owner', 'admin', 'recruiter'])`.
- `public.storage_object_org_id(p_object_name text)` — immutable helper safely parsing `(storage.foldername(p_object_name))[1]` as `uuid` (returns `null` when the leading folder segment is missing or not a valid UUID).
- `public.is_super_admin()` (added in `009`) — returns `true` when `auth.uid()` has `profiles.is_super_admin = true` and `profiles.account_status = 'active'` (`REVOKE ... FROM public, anon`, `GRANT EXECUTE ... TO authenticated`).

### Role-Based RLS Matrix

- **Reads (`SELECT`)**: All active organization members (`is_org_member(organization_id)`), including `viewer`.
- **`organizations`**:
  - `SELECT`: active org members. `UPDATE`: org admins/owners; `trg_organizations_protect_status` (added in `009`) blocks `authenticated` callers from modifying `status`.
- **`profiles`**:
  - `SELECT`: self (`id = auth.uid()`) or co-members (`status in ('active', 'invited')`) in organizations where the caller is an active member (`user_organization_ids()`).
  - `INSERT` / `UPDATE`: self (`id = auth.uid()`); `trg_profiles_protect_sensitive_columns` (extended in `009` to `BEFORE INSERT OR UPDATE`) blocks `authenticated` callers from setting/modifying `email` (must match JWT on insert), `onboarding_completed`, `onboarding_completed_at`, `is_super_admin`, or `account_status`, and enforces `default_organization_id is null or is_org_member(default_organization_id)`.
- **`organization_members` management (`INSERT`, `UPDATE`, `DELETE`)**:
  - `owner`: can manage all organization memberships, including `owner` memberships.
  - `admin`: can manage non-owner memberships only (`role <> 'owner'`); cannot create, modify, or delete `owner` memberships.
  - `trg_organization_members_protect_last_owner` (`BEFORE UPDATE OR DELETE`, acquiring `pg_advisory_xact_lock(hashtext(old.organization_id::text))`) prevents deleting, suspending, or demoting the last active `owner` of an organization.
- **`candidates`, `resumes`, `resume_chunks`, `interview_events`**:
  - `INSERT` / `UPDATE`: `owner`, `admin`, `recruiter`, `hiring_manager`.
  - `DELETE`: `owner`, `admin`, `recruiter`.
- **`jobs`**:
  - `INSERT` / `UPDATE`: `owner`, `admin`, `recruiter` (`hiring_manager` and `viewer` are read-only).
  - `DELETE`: `owner`, `admin`.
- **`candidate_job_matches`**:
  - `INSERT` / `UPDATE`: `owner`, `admin`, `recruiter`, `hiring_manager`.
  - `DELETE`: `owner`, `admin`.
- **`approval_requests`**:
  - `INSERT`: `owner`, `admin`, `recruiter`.
  - `UPDATE`: `owner`, `admin`, `recruiter`, `hiring_manager`.
  - `DELETE`: `owner`, `admin`.
- **`agent_runs`, `agent_tool_logs`, `evaluation_runs`, `evaluation_cases`**:
  - `INSERT` / `UPDATE` / `DELETE`: `owner`, `admin` (normally written by backend `service_role`).
- **`audit_logs`**:
  - `SELECT` only for `authenticated` org members; no `INSERT`/`UPDATE`/`DELETE` policies for `authenticated`.
- **`assistant_conversations` & `assistant_messages`** (`006`):
  - `SELECT` / `INSERT` / `UPDATE` / `DELETE`: strictly org-member AND owning-user isolated (`is_org_member(organization_id) and user_id = auth.uid()`; messages verify parent conversation ownership via `EXISTS`).
- **`platform_audit_logs`** (`009`):
  - `SELECT` only for `authenticated` callers satisfying `public.is_super_admin()`. Writes occur via `service_role` only.
- **`platform_settings`** (`009`):
  - `SELECT` for all `authenticated` callers (`using (true)`). Writes occur via `service_role` only.
- **`calendar_connections` & `calendar_oauth_states`** (`010`):
  - RLS enabled with **zero** policies for `anon`/`authenticated` and explicit `REVOKE ALL ... FROM anon, authenticated`. All access occurs via backend `service_role` endpoints only.

### Private Storage Bucket & RLS (`storage.buckets` / `storage.objects`)

- **Bucket**: `'resumes'` (`public = false`, `file_size_limit = 10485760` / 10 MB, `allowed_mime_types = array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']`).
- **Path convention**: `{organization_id}/{resume_id}/{sanitized_filename}` — tenant isolation is enforced in `storage.objects` policies via `public.storage_object_org_id(name)` (first folder segment `(storage.foldername(name))[1]`):
  - `resumes_storage_select` (`SELECT`): `public.is_org_member(...)` (all active org members).
  - `resumes_storage_insert` (`INSERT`): `public.can_write_org_data(...)` (`owner`, `admin`, `recruiter`, `hiring_manager`).
  - `resumes_storage_update` (`UPDATE`): `public.can_write_org_data(...)` (`owner`, `admin`, `recruiter`, `hiring_manager`).
  - `resumes_storage_delete` (`DELETE`): `public.is_org_admin_or_recruiter(...)` (`owner`, `admin`, `recruiter`).
  - Backend downloads/previews issue short-lived signed URLs via `service_role`; never expose public bucket URLs.

### RPCs

- `public.match_resume_chunks(p_organization_id uuid, p_query_embedding vector(768), p_match_count int default 10, p_candidate_id uuid default null, p_resume_id uuid default null, p_min_similarity double precision default 0.0, p_skills text[] default null)` (upgraded in `006`) — cosine similarity RPC enforcing `rc.organization_id = p_organization_id`, `(auth.role() = 'service_role' or public.is_org_member(rc.organization_id))`, optional candidate/resume/similarity/skills filters, returning chunk fields plus joined `candidate_name`, `candidate_title`, `resume_file_name`, and `similarity` (`limit` clamped `1..50`; `REVOKE ALL ... FROM public, anon`, `GRANT EXECUTE ... TO authenticated, service_role`).
- `public.bootstrap_organization_for_user(p_user_id uuid, p_email text, p_full_name text, p_organization_name text, p_slug text default null, p_organization_type text default null, p_team_size text default null, p_role_in_organization text default null)` — `service_role`-only `SECURITY DEFINER` RPC using `pg_advisory_xact_lock(hashtext(p_user_id::text))` to atomically check existing active membership (ensuring `profiles.onboarding_completed = true` and returning `already_existed: true`) or create `organizations` (with `organization_type`, `team_size`), upsert `profiles` (`role_in_organization`, `onboarding_completed = true`, `onboarding_completed_at`), insert `owner` in `organization_members`, and write an `audit_logs` (`organization.bootstrapped`) record.

## Optional Demo Seed

- [../supabase/seed_demo.sql](../supabase/seed_demo.sql) inserts synthetic non-production demo data using deterministic UUIDs and `ON CONFLICT DO NOTHING`. Never run it in production.
