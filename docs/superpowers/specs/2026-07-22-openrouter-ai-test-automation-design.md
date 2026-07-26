# OpenRouter AI Test Automation — Product and Engineering Design

Date: 2026-07-22
Status: approved direction; implementation pending deterministic runner
Owner: primary Codex task
Parent roadmap: `2026-07-22-backend-testing-automation-roadmap.md`

## 1. Outcome

Add an optional AI layer that can design, run, and explain API tests through
OpenRouter while preserving deterministic assertions as the source of truth.
The application uses one server-configured model while user-facing model
selection is paused. A developer can ask it to test one endpoint or a backend,
review its proposed plan, approve execution, and inspect a report that records
both deterministic evidence and the AI activity that produced it.

The AI layer must never be required to create or run ordinary automated tests.
If OpenRouter is unconfigured, unavailable, or over budget, manual authoring
and deterministic execution continue to work unchanged.

## 2. Non-negotiable principles

1. The assertion engine—not a model—decides pass, fail, error, or skipped.
2. AI-generated tests are drafts until a person approves them.
3. Every AI result is reproducible enough to audit: model, provider routing,
   prompt version, parameters, tool calls, input hashes, tokens, cost, and time.
4. Secrets and unredacted credentials never enter an AI prompt or transcript.
5. The agent gets narrow tools; it does not receive unrestricted network,
   filesystem, database, shell, browser, or production access.
6. Destructive, load, security, and protected-environment tests require an
   explicit policy and human approval.
7. Every source and test file stays below 600 lines and owns one responsibility.

## 3. Developer journeys

### 3.1 Generate tests with AI

1. Open a backend or endpoint and choose **Generate with AI**.
2. Choose goals such as happy path, negative inputs, auth, boundaries,
   workflows, schema conformance, or failure recovery.
3. Preview exactly what endpoint metadata and redacted examples will be sent.
4. Set limits for proposed cases, AI tokens, estimated cost, and run requests.
5. Generate a draft plan with rationale and coverage labels.
6. Accept, edit, or reject each proposal; nothing is silently saved.
7. Save approved cases to the deterministic test catalogue.

### 3.2 Supervised AI run

1. Choose **Run with AI** for an endpoint, suite, or backend.
2. Review the environment, test budget, request ceiling, and safety tier.
3. The agent inspects only the allowed schemas and redacted examples.
4. It creates draft cases or selects existing cases through typed tools.
5. Protected or newly generated actions pause for approval.
6. The deterministic runner executes approved cases.
7. The agent may inspect bounded, redacted results and propose follow-up cases.
8. The report separates assertion outcomes from AI observations.

### 3.3 Explain a failure

1. Open a failed deterministic run and choose **Explain with AI**.
2. Preview the bounded evidence that will be shared.
3. Receive a concise cause hypothesis, evidence citations, confidence, and
   recommended next checks.
4. Convert an approved recommendation into a draft regression test.

## 4. Product surfaces and navigation

The primary task owns the top-level navigation and interaction model.

```text
Backends
  └─ Backend detail
      ├─ Overview
      ├─ Endpoints
      ├─ Tests
      ├─ Suites
      └─ Runs

Testing
  ├─ Tests
  ├─ Suites
  ├─ Runs & reports
  └─ AI Runner
      ├─ New run
      ├─ Drafts
      ├─ Activity
      └─ Settings
```

Required UX behavior:

- Preserve backend and endpoint context when moving among tests and reports.
- Use stable URLs for backend, endpoint, test, suite, run, and AI activity.
- Show breadcrumbs and a compact backend switcher instead of forcing users
  through the catalogue for every context change.
- Put **Run**, **Generate**, and **Explain** beside the object they affect.
- Do not expose model/provider selection while it is paused. Show only whether
  the server-configured AI capability is available and which safety limits apply.
- Show a persistent cost/request estimate before an AI run begins.
- Display queued, waiting-for-approval, running, stopped, completed, and failed
  states consistently with deterministic runs.
- Provide keyboard navigation, accessible labels, mobile layouts, useful empty
  states, and error recovery without losing form input.

## 5. OpenRouter integration contract

### 5.1 Server boundary

- Call OpenRouter only from a server route or server-owned service module.
- Read the API key from server-side secret configuration; never persist it in
  Zustand, local storage, reports, analytics, client bundles, or error bodies.
- Send `Authorization: Bearer ...`, application attribution headers, and a
  stable pseudonymous end-user identifier where policy permits.
- Apply timeouts, cancellation, bounded retries with jitter, and typed error
  categories for authentication, rate limit, provider, schema, and network
  failures.
- Keep the transport behind an `AiModelGateway` interface so deterministic
  test code and UI do not depend directly on OpenRouter response shapes.

### 5.2 Model catalogue

Load models from `GET https://openrouter.ai/api/v1/models`, cache briefly on the
server, and expose only normalized safe fields to the browser:

- model ID and display name;
- description and creation/deprecation metadata;
- context and output limits;
- input/output modalities;
- supported parameters and features;
- prompt, completion, request, image, and cache pricing;
- compatibility with tools, JSON mode, and structured outputs.

The server must reject a configured model that lacks the capability needed by
the task. Test generation requires strict structured outputs. Agent runs
require both structured outputs and tool calling. The browser receives only a
capability/availability result, not a selectable model catalogue.

### 5.3 Completion requests

Use `POST https://openrouter.ai/api/v1/chat/completions` with:

- an explicit model ID or reviewed fallback list;
- versioned system and task prompts;
- strict `response_format: { type: "json_schema" }` when supported;
- a small typed tool set for supervised agent runs;
- conservative temperature and explicit output-token limits;
- provider preferences derived from organization policy;
- streaming for progress UX only when it does not compromise schema validation.

Validate all structured output again at the server boundary. A syntactically
valid model response is untrusted input until it passes the application schema
and policy checks.

### 5.4 Provider and privacy controls

Organization policy can configure:

- whether provider fallbacks are allowed;
- allowed and denied providers;
- maximum prompt and completion price;
- `data_collection: "deny"` for API test data;
- zero-data-retention guardrails where the account supports them;
- allowed models and maximum spend per day, month, project, user, and run;
- whether redacted request or response bodies may be shared at all.

The UI must explain when privacy restrictions or missing capabilities make the
server-configured model unavailable. It must not offer an in-browser override
or silently relax a privacy or provider policy to make a request succeed.

## 6. Agent tools

The agent may call only server-implemented, schema-validated tools:

| Tool | Capability | Important limit |
|---|---|---|
| `list_endpoints` | Read endpoint summaries and coverage | Current project/backend only. |
| `get_endpoint_contract` | Read method, route, schemas, and redacted examples | No raw secrets or hidden environment values. |
| `list_tests` | Read existing test summaries | Bounded results; definitions only when requested. |
| `draft_test_cases` | Propose unsaved cases | Count and assertion kinds are policy-limited. |
| `run_test_cases` | Invoke deterministic execution | Approved cases, target, request count, and safety tier only. |
| `get_run_results` | Read bounded redacted assertion evidence | No unbounded bodies or secret-bearing headers. |
| `propose_follow_up` | Add a draft based on evidence | Cannot save, baseline, or execute by itself. |

The agent cannot delete definitions, approve itself, change environments,
write secrets, alter baselines, bypass target authorization, start load or
security scans, or call an arbitrary URL.

## 7. AI-generated case contract

Every proposed case includes:

- stable draft ID and source endpoint;
- title, purpose, risk, and coverage labels;
- request variant and proposed inputs using placeholders, not secrets;
- deterministic assertions using supported assertion kinds;
- preconditions and cleanup needs;
- safety classification: read-only, state-changing, destructive, load, or
  security;
- rationale linked to OpenAPI/schema/example evidence;
- confidence and known assumptions;
- prompt and generator version.

Reject output that invents unsupported methods, routes, schemas, response
paths, credentials, or arbitrary executable code. Unsupported ideas can appear
as recommendations, but not as executable cases.

## 8. Execution and approval policy

Default approval rules:

| Action | Default |
|---|---|
| Read schemas and endpoint metadata | Allowed. |
| Read redacted examples | Allowed after preview/organization policy. |
| Generate draft tests | Allowed within token/case budget. |
| Save or replace a test | Human approval required. |
| Run existing read-only tests in non-production | Allowed within request budget. |
| Run newly generated or state-changing tests | Human approval required. |
| Run against production | Project policy and explicit approval required. |
| Load, security, destructive, or arbitrary-target action | Prohibited until a dedicated authorized workflow exists. |

An AI run stops when it reaches any request, token, cost, elapsed-time,
tool-call, retry, or generated-case limit. Stopping is a reported outcome, not
an assertion failure.

## 9. Reproducibility and records

Persist an immutable `AiActivityRecord` beside the deterministic run:

- activity and related run IDs;
- server-configured model and resolved model/provider when returned;
- model-catalog snapshot or capability hash;
- prompt-template name/version and hash;
- generation parameters, fallback list, and provider policy;
- input artifact hashes and redaction policy version;
- validated structured outputs and all tool-call arguments/results, bounded;
- approvals, approver, timestamps, and policy decisions;
- prompt, completion, reasoning, cached, and total token counts;
- reported generation cost and application budget calculation;
- completion, refusal, stopped, failed, or policy-blocked outcome.

Do not persist chain-of-thought. Store only user-visible summaries and the
structured rationale required to audit a recommendation.

## 10. Failure model

AI-specific states are distinct from test outcomes:

- `configuration_error`: missing/invalid server key or application setting;
- `model_unavailable`: model removed, deprecated, or incompatible;
- `provider_error`: upstream provider failed after permitted fallback;
- `rate_limited`: OpenRouter or provider limit reached;
- `budget_exceeded`: projected or actual limit reached;
- `invalid_output`: structured response failed validation;
- `policy_blocked`: privacy, provider, target, or action rule rejected it;
- `approval_required`: waiting for a person rather than failed;
- `cancelled` or `timed_out`;
- `completed`.

None of these may be mislabeled as an API-under-test failure.

## 11. Module boundaries

Recommended modules, each below 600 lines:

```text
lib/ai/
  gateway.ts                 # provider-independent interface
  types.ts                   # model, activity, budget, and error contracts
  model-policy.ts            # capability/privacy/cost filtering
  redaction.ts               # prompt-safe bounded artifacts
  prompts/                   # one versioned task prompt per file
  schemas/                   # structured-output validators
lib/ai/openrouter/
  client.ts                  # HTTP transport only
  normalize-model.ts         # catalogue normalization
  completion.ts              # request/response mapping
  errors.ts                  # typed upstream errors
lib/testing/ai/
  generate-tests.ts          # model proposal to deterministic drafts
  agent-tools.ts             # narrow tool definitions and dispatcher
  activity-store.ts          # immutable AI history
app/api/ai/
  models/route.ts
  generate-tests/route.ts
  runs/route.ts
components/testing/ai/
  model-picker.tsx
  run-config.tsx
  draft-review.tsx
  activity-view.tsx
```

React components own presentation and local interaction. Hooks own data and
workflow state. Server routes authenticate and authorize, then delegate to
services. Provider mapping stays isolated from the deterministic runner.

## 12. Delivery slices

### Slice A — server AI configuration

- Server-only OpenRouter configuration health check.
- Server-side model capability validation and a browser-safe availability endpoint.
- One server-configured model; user-facing model selection remains paused.
- Provider/privacy/budget policy with disabled-state explanations.

### Slice B — reviewed AI generation

- Structured schema for proposed cases.
- Versioned generation prompt using endpoint/OpenAPI context.
- Draft review, bulk accept/reject, edit, and provenance.
- Promote approved proposals to ordinary deterministic tests.

### Slice C — supervised AI runner

- Narrow tool dispatcher and request/cost/time ceilings.
- Approval checkpoints for generated or state-changing actions.
- Streaming activity timeline and cancellation.
- Deterministic runner integration and immutable activity records.

### Slice D — diagnosis and maintenance

- Evidence-grounded failure explanation.
- Gap analysis and follow-up regression drafts.
- Spec-change repair proposals with explicit review.
- Quality metrics for acceptance, usefulness, cost, and policy blocks.

## 13. Acceptance criteria

- The browser never receives an OpenRouter API key.
- No prompt or AI record contains a configured secret value.
- Model choices are sourced from the current catalogue and capability-filtered.
- Every model output is validated before it can become a test or tool call.
- AI cannot directly determine deterministic pass/fail state.
- Generated tests remain drafts until approved.
- Protected actions cannot run without recorded approval.
- Per-run request, time, token, output, and cost ceilings are enforced.
- Reports show deterministic evidence separately from AI conclusions.
- A missing key, disabled AI, or provider outage does not break manual testing.
- Focused tests cover model policy, schema validation, redaction, budgets,
  approval transitions, tool authorization, and upstream error mapping.
- Every changed source and test file remains below 600 lines.

## 14. Current official API basis

This design was checked against the current OpenRouter documentation on
2026-07-22:

- [API overview and chat completion schema](https://openrouter.ai/docs/api-reference/overview)
- [Models API](https://openrouter.ai/docs/guides/overview/models)
- [Provider routing and data policy](https://openrouter.ai/docs/guides/routing/provider-selection)
- [Usage accounting](https://openrouter.ai/docs/cookbook/administration/usage-accounting)
- [Application attribution](https://openrouter.ai/docs/app-attribution)

Implementation must re-check these interfaces before adding the OpenRouter
client because model metadata and SDK/API shapes can evolve.
