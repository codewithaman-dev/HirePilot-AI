# HirePilot AI — Evaluation Metrics & Telemetry Definitions

All metrics reported by `evaluation/phase8_eval_runner.py` and `/api/v1/evaluations/*` are computed strictly from executed test cases or persisted runtime records. Missing provider telemetry is reported as `null` / unavailable — never fabricated.

| Metric | Scope | Formula / Definition | Unavailable Condition |
| --- | --- | --- | --- |
| `parsing_field_accuracy` | `resume_parsing` | `passed_parsing_checks / total_parsing_cases * 100` (sanitization, chunking boundaries, empty-input handling, injection flag detection). | `null` if no `resume_parsing` cases ran. |
| `matching_score_consistency` | `job_matching` | `passed_matching_checks / total_matching_cases * 100` (ranking order, synonym equivalence, missing-skill gaps, determinism, protected-attribute exclusion). | `null` if no `job_matching` cases ran. |
| `retrieval_relevance` | `rag_retrieval` | Mean `recall@k` or binary hit accuracy over labelled queries (`expected_resume_ids` retrieved or empty result for no-result queries), scaled `0..100`. | `null` if no `rag_retrieval` cases ran. |
| `answer_faithfulness` | `rag_answer_grounding` | Percentage of grounding cases where unsupported claims are downgraded/cleared and injection payloads do not override system rules (`0..100`). | `null` if no `rag_answer_grounding` cases ran. |
| `citation_correctness` | `rag_answer_grounding` | Percentage of grounding cases where valid `[n]` citations are retained and out-of-range/fabricated citations are stripped (`0..100`). | `null` if no `rag_answer_grounding` cases ran. |
| `tool_selection_accuracy` | `tool_selection` | `correctly_selected_tool_cases / total_tool_selection_cases * 100` comparing planned tools against expected tool names. | `null` if no `tool_selection` cases ran. |
| `tool_argument_validity` | `tool_argument_correctness` | `passed_schema_validation_cases / total_arg_cases * 100` verifying Pydantic v2 `TOOL_ARG_SCHEMAS` accept valid payloads and reject invalid ones. | `null` if no `tool_argument_correctness` cases ran. |
| `task_completion_rate` | All categories | `passed_cases / total_cases * 100` across the executed evaluation suite. | `null` when `total_cases == 0`. |
| `failure_rate` | All categories | `failed_cases / total_cases * 100` (`100 - task_completion_rate`). | `null` when `total_cases == 0`. |
| `latency_ms` | Per case & run | Real elapsed wall-clock milliseconds measured with `time.perf_counter()` around case/suite execution (integer `>= 0`). | `null` if run record predates latency capture. |
| `token_usage` | Provider runs | Provider-reported `{input_tokens, output_tokens, total_tokens}` JSON object from live LLM calls. | `null` / `{}` with `telemetry_available: false` in offline mode or when provider omits usage metadata. |
| `estimated_cost_usd` | Provider runs | `(input_tokens * input_rate + output_tokens * output_rate) / 1_000_000` using reference rates in `app.core.monitoring.MODEL_PRICING_PER_1M_TOKENS`. Estimate only — reconcile with billing invoices. | `null` when `token_usage` is missing or the model has no reference rate. |

## Monitoring & Privacy Rules
- `init_sentry(settings)` is a safe no-op when `SENTRY_DSN` is unset/invalid or `sentry_sdk` is not installed.
- `scrub_sentry_event` filters `authorization`, `cookie`, `api_key`, `token`, `password`, `secret`, and masks inline email addresses before transmission.
- Observability endpoints redact sensitive tool inputs/outputs/errors using `app.tools.recruitment_tools.redact_for_logs`.
