# Delivery Plan — One House for Backend and Contract Testing

Date: 2026-07-29
Status: active plan; supersedes the four 2026-07-22 specs
Research input: `2026-07-29-market-and-feature-research.md`
Documentation plan: `2026-07-29-product-documentation-plan.md`

This document lists **everything not yet done**, in the order it should be
built, together with the expansions needed to make this a complete testing
house for backends *and* smart contracts.

---

## 0. How to read this

- Items are ordered by build sequence. Later items assume earlier ones exist.
- **Gap** = promised by a prior spec and never delivered.
  **Expansion** = new capability from the 2026 research.
  **Improvement** = existing capability that must get better.
- Every phase has an exit criterion. A phase is not done until it passes.
- The under-600-line rule, `pnpm`, shadcn/Tailwind, Zustand + Zod, TanStack
  Query, CASL, and the components/modules split continue to apply throughout.

### Hard constraints carried forward

These were verified in code and must not be re-litigated:

1. **Contract testing is ABI-driven.** `ABI + address + chain RPC` via
   viem/abitype/wagmi. No Solidity source, no compiler, no deployment pipeline.
2. **AI run policy is server-owned.** `lib/ai/draft-policy.ts` decides model,
   budget, routing, privacy. The browser sends `{ operation, goals }` only.
   Client-supplied policy fields are rejected with 400.
3. **AI never decides pass/fail.** Deterministic assertions are the only source
   of truth. AI output is a draft until a human approves it.
4. **The configured AI model must support strict structured outputs**, and no
   free OpenRouter endpoint satisfies zero-data-retention — a paid model is
   required. `openai/gpt-4o-mini` is verified working; the GPT-5 family is
   excluded while `temperature` is unconditionally sent; Anthropic endpoints
   fail the `zdr` filter.
5. **Secrets never enter a prompt, report, export, or AI record.**

---

## Phase 1 — Close the execution-mode gap

*Rationale: "one test definition, many execution modes" is the product's
founding promise and is currently unfulfilled. Everything downstream — CI gates,
scheduling, monitoring — depends on a runner that works outside the browser.*

### 1.1 Headless CLI runner — **Gap**

The package declares no `bin`. Build a CLI that consumes the existing portable
project manifest and executes through the same `lib/testing/runner.ts` path the
UI uses.

- `contract-tester run <manifest> --env <name> --suite <id>`
- Exit code 1 on any assertion failure; 0 on success.
- `--reporter junit|json|html|cli`, reusing `lib/testing/report-export.ts`.
- Secret resolution from environment variables only — never from the manifest.
- Deterministic ordering identical to a UI run, verified by a parity test.

**Do not fork the engine.** The CLI is a thin adapter; any divergence between
UI and CLI results destroys the product's core claim.

### 1.2 CI integration — **Gap**

- A GitHub Actions example workflow in `.github/workflows/`.
- JUnit **and SARIF** output; SARIF unlocks native code-scanning surfaces.
- Inline PR annotations naming the exact field that mismatched.
- A documented Docker invocation for self-hosted runners.

### 1.3 Staged pipeline model — **Expansion** *(Total Shift Left)*

Three suites, not one, each bound to a different moment:

| Stage | Runs | Target |
|---|---|---|
| Pre-commit | spec lint + changed-endpoint tests | seconds |
| Pull request | full contract suite + generated functional tests **against mocks** | under 5 min |
| Pre-deploy | smoke suite against the deployed environment | minutes |

Running the PR gate against mocks removes environment flakiness from merge
decisions while still catching contract violations.

**Decided 2026-07-29:** the mock server is a **Phase 1 dependency**, pulled
forward from Phase 9.3. The PR stage runs against generated mocks from the
start — no live-environment interim step. Mocks must therefore be built before
the PR gate is declared done.

### 1.4 Test selection and sharding — **Expansion** *(Total Shift Left)*

- Affected-path-only selection on feature branches; full suite on `main`.
- Sharded parallel execution across endpoints and suites.
- A stated feedback-time budget the runner is measured against.

### 1.5 Control API — **Expansion** *(Total Shift Left)*

A documented REST surface to trigger a test pack, poll status, and retrieve
results, so pipelines can integrate without installing a binary. The route
layer and auth guards already exist; this is a new namespace, not new
infrastructure.

### 1.6 Canonical on-disk project format — **Expansion** *(Bruno-inspired)*

Promote the portable manifest from an export blob to a committed, diffable
directory layout so suites live in the consumer's repo and get reviewed in PRs.

**Exit criteria:** a team creates a suite in the UI, commits it, runs it in CI,
fails the build on an assertion, and reproduces the identical failure locally.
This is the unmet Phase 1 exit criterion from the retired roadmap.

---

## Phase 2 — Contract testing engine (ABI-driven)

*Rationale: the product is named Contract Tester, ships a full contract
interaction surface, and cannot test a contract. This is the largest gap between
promise and reality, and the clearest differentiator.*

### 2.1 Contract test case model — **Expansion**

Mirror `ApiTestCase` with a `ContractTestCase` sharing the run/report model:

- target: contract id, address, chain, ABI function;
- typed inputs reusing `modules/contract/utils/abi-form.ts` coercion;
- execution mode: `read`, `simulate`, or `write`;
- caller identity: connected wallet, impersonated address, or fork account;
- value, gas limit, and block tag (`latest` or pinned height).

Reuse the existing types in `lib/testing/types.ts` rather than inventing a
parallel run model — one report surface must cover both domains.

### 2.2 Contract assertion families — **Expansion**

Same declarative shape as HTTP assertions, evaluated against decoded results:

| Family | Examples |
|---|---|
| Return value | equals, in set, type, numeric compare/range, address equality, BigInt-safe bounds |
| Revert behaviour | reverts, does not revert, exact custom-error name, decoded error args, revert string match |
| Events | event emitted, emitted N times, indexed arg equality, ordered event sequence, event absence |
| State delta | balance/return-value change between two calls, monotonicity, exact delta |
| Gas | gas under budget, gas regression vs. stored baseline |
| Receipt | status, confirmations, log count |
| ABI shape | function exists, is `view`/`payable`, expected selector — static checks needing no RPC |

BigInt handling, decimal-aware comparison, and checksum-insensitive address
equality are required from day one; they are the top sources of false failures.

### 2.3 Safe-by-default execution — **Expansion** *(Tenderly-inspired)*

- **Simulate before send, always.** A write test defaults to simulation; real
  submission requires explicit per-run opt-in.
- Configurable RPC target per environment: public node, local fork, or a
  virtual-network URL.
- Mainnet writes require the same explicit-approval gate as destructive HTTP
  tests, with a persistent warning.
- Revert reasons decoded to human-readable text in evidence.

### 2.4 Deterministic contract case generation — **Expansion**

From the ABI alone, generate a reviewable baseline per contract:

- every zero-input `view` function called and snapshotted;
- type-boundary inputs per parameter (zero address, `type(uintN).max`, empty
  bytes/array, max-length arrays);
- access-control probes: state-changing functions called from a non-owner
  address expecting a revert;
- `payable`/non-`payable` value probes;
- ABI-shape risk findings (state-changing functions emitting no event, absent
  access-control surface, proxy patterns).

Same rules as HTTP generation: deterministic, idempotent, seeded, with explicit
skips and reasons. Write-mode cases arrive **disabled pending review**.

### 2.5 Invariant assertions — **Expansion** *(Foundry/Echidna-inspired)*

The highest-value idea transferable from Solidity tooling. Express a property
that must hold after any call in a sequence — "sum of tracked balances equals
`totalSupply()`", "`paused()` false implies transfers succeed" — and evaluate it
between every step of a contract suite. ABI-only and fully achievable.

**Exit criteria:** a user imports an ABI, generates a baseline, runs reads and
simulated writes against a fork, asserts an emitted event and a custom error,
sees an invariant break flagged mid-sequence, and gets one report covering it.

---

## Phase 3 — Hybrid backend ↔ chain workflows

*Rationale: no competitor in either category covers this seam. It is the
strongest defensible position available.*

### 3.1 Unified workflow steps — **Expansion**

Extend `lib/testing/workflow.ts` so a single ordered workflow mixes HTTP and
contract steps, sharing one variable scope and extraction model:

> authenticate → call backend for a signature → submit a contract write with it
> → assert the emitted event → poll the backend until it reflects the on-chain
> state → assert the final API response.

### 3.2 Cross-domain extraction and binding — **Improvement**

The drag-binding system (`lib/bindings/`) already moves backend values into
contract inputs interactively. Make that relationship *saveable as a test step*
rather than a live-only interaction.

### 3.3 Eventual-consistency primitives — **Expansion**

Chain state settles asynchronously. Provide bounded polling with explicit
timeouts — "await N confirmations", "poll until this endpoint returns X, max
30s" — as first-class step types rather than sleeps.

**Exit criteria:** the signature → write → event → backend-reflection workflow
runs end to end, deterministically, in the UI and the CLI, with one report.

---

## Phase 4 — Professional reporting

*Rationale: explicitly requested. Reports currently list results; they should
explain state and change.*

### 4.1 Change-first run view — **Improvement** *(Allure-inspired)*

Lead with what changed since the last run — newly failing, newly fixed, still
failing, newly flaky — instead of a flat pass/fail table. The comparison engine
(`lib/testing/run-comparison.ts`) already computes this; it needs to become the
default view.

### 4.2 Dashboards and trends — **Improvement**

Coverage over time, pass-rate and latency trends, failure categories, and spend.
Follow the `dataviz` skill for chart work: consistent palette, light/dark
parity, accessible contrast.

### 4.3 Flaky-test quarantine lifecycle — **Expansion**

Flake confidence is already computed. Add the workflow around it: quarantine a
test, track quarantine age, exclude from gates while visible, and require an
explicit exit.

### 4.4 Shareable, branded report artifacts — **Improvement**

Upgrade the HTML export to a self-contained professional artifact: summary
header, environment and seed provenance, per-case evidence, expected-vs-actual
diffs, and replay commands. Keep it dependency-free and offline-openable.

### 4.5 Report retention and comparison — **Gap**

Accepted baselines (carried over from the retired plan) plus explicit retention
policy and cross-run diffing.

### 4.6 Coverage taxonomy — **Improvement** *(Total Shift Left)*

Replace single-percentage endpoint coverage with two tiers. *Functional*
coverage answers "is this endpoint exercised at all". *Production-grade*
coverage decomposes into **schema, headers, auth, routing, performance, data
integrity, and error body**, each independently reported.

This turns coverage from a vanity number into a work queue: an endpoint at 100%
functional but 0% auth coverage is a specific, actionable gap.

### 4.7 Notifications and KPIs — **Expansion** *(Total Shift Left)*

- Slack/Teams notification on breaking changes and newly failing gates.
- Tracked KPIs: endpoint coverage %, **drift caught pre-merge**, PR pass rate,
  and AI draft acceptance rate.
- Full request/response diff visibility on every failure, not only on demand.

**Exit criteria:** a lead opens one page and answers — is the API healthy, what
regressed, what is flaky, what is untested, what did it cost.

---

## Phase 5 — Navigation and interaction simplification

*Rationale: explicitly requested. The surface now spans six workspace routes,
several dialogs, and floating panels.*

### 5.1 Information-architecture pass — **Improvement**

Currently `/testing/[backendId]` fans out to tests, suites, runs, and ai, while
contracts live on an unrelated `/contract/[id]` route with no testing surface.
Unify into one project workspace where a *project* owns backends **and**
contracts, and testing is a single verb across both.

### 5.2 Reduce depth — **Improvement**

Audit every dialog-inside-dialog and floating panel. Prefer inline expansion and
side sheets. Target: any primary action reachable in two clicks from the
workspace.

### 5.3 Command palette and search — **Expansion**

Global `⌘K` across endpoints, contracts, tests, suites, and runs.

### 5.4 Progressive disclosure — **Improvement**

Advanced controls (mutations, seeds, boundary categories, safety tiers) collapse
behind a clear "Advanced" boundary so the default path stays legible.

### 5.5 Mobile and accessibility completion — **Improvement**

Full keyboard paths, labelled controls, useful empty states, and error recovery
that does not lose form input, verified on the target breakpoints.

**Exit criteria:** a new user imports a spec or ABI and reaches a passing test
without documentation.

---

## Phase 6 — Assertion and generation robustness — **done 2026-07-31**

*Rationale: explicitly requested ("assertions and AI generated tests can be
robust").*

Delivered in full: engine, CLI, UI, and documentation. Summary and the defects
it uncovered: `../steps/2026-07-31-step-6-assertion-and-generation-robustness.md`.

### 6.1 Failure shrinking — **done** *(Schemathesis-inspired)*

When a generated case fails, minimise the input before reporting. An unshrunk
generated failure is noise; a minimal one is a bug report.

### 6.2 Aggregate threshold assertions — **done** *(k6-inspired)*

Assertions over run statistics, not just single responses: p95 under budget,
error rate under 1%, throughput floors. These become CI gate criteria.

### 6.3 Undocumented-behaviour checks — **done**

Flag any status, header, or response field the imported spec does not document —
the check that catches drift no schema assertion will.

### 6.4 Stateful sequence generation — **done**

Generate ordered sequences from spec links (create → read → update → delete)
rather than isolated calls only.

### 6.5 Assertion authoring ergonomics — **done**

Suggested assertions from an observed response, one-click promotion of an actual
value to an expectation, and bulk editing across cases.

### 6.6 Spec quality gate — **done** *(Total Shift Left)*

Generating tests from an incomplete spec produces confident, incomplete
coverage. Lint the spec before trusting it:

- Spectral-style rules on import and on every PR.
- Require descriptions, examples, and complete error-response documentation.
- Enforce a documented status-code checklist — 200, 201, 400, 401, 403, 404,
  409, 422, 500 — and report which are undocumented.
- Surface spec quality as a score next to coverage, since one bounds the other.

---

## Phase 7 — AI robustness and completion — **done 2026-07-31**

Delivered in full: reason plumbing, all three routes with team-scoped evidence,
self-healing proposals, quality metrics, contract drafting, and the suite audit.
Summary: `../steps/2026-07-31-step-7-ai-robustness-and-completion.md`.

### 7.1 Surface the real failure reason — **done**

`app/api/ai/generate-tests/route.ts` collapses every failure into one generic
message. Return the policy reason (`structured_output_required`,
`budget_exceeded`) without leaking provider internals. This cost a full
debugging session on 2026-07-29.

### 7.2 Connect the three stub routes — **done**

**Decided 2026-07-29: build all three.** `runs`, `explain-failure`, and
`coverage-gaps` currently export handlers backed by `unavailableService` and
fail closed with `configuration_error`. The engine behind them already exists
and is tested — `agent-tools.ts`, `agent-loop.ts`, `agent-policy.ts`,
`agent-redaction.ts`, `analysis-service.ts`, `failure-evidence.ts`,
`coverage-evidence.ts`. What is missing is the tenant evidence loaders and the
UI.

Build in this order, cheapest and most valuable first:

1. **`explain-failure`** — reads one existing run's evidence. Needs a loader
   that resolves a run for the authenticated team, bounded and redacted, plus a
   result panel on the run report. Smallest scope, clearest payoff.
2. **`coverage-gaps`** — reads coverage metadata already computed by
   `coverage-analytics.ts`. Needs the tenant loader and a surface on the
   Quality view.
3. **`runs`** (supervised agent) — the largest. Needs an activity timeline,
   approval checkpoints for generated or state-changing actions, cancellation,
   and immutable activity records written beside the deterministic run.

Non-negotiable throughout: evidence loaders are team-scoped and fail closed on
any ambiguity; the agent still cannot decide pass/fail; every tool call stays
budget-bounded and recorded.

### 7.3 Self-healing as reviewable proposals — **done**

When an intentional API change breaks assertions, propose a patch diff with
confidence — never a silent edit. Human approval stays mandatory.

### 7.4 AI quality metrics — **done**

Track draft acceptance, edit, and rejection rates, and cost per accepted case.
Research is clear that generation *volume* is not a success measure; acceptance
is.

### 7.5 Contract-aware AI drafting — **done**

Extend the draft generator to ABIs: propose contract test cases with the same
review gate, redaction, and provenance as HTTP drafts.

### 7.6 Periodic suite audit — **done**

Scheduled review prompt surfacing stale, never-failing, and long-quarantined
tests — the documented mitigation for AI-driven false confidence.

---

## Phase 8 — Contract testing for APIs (the other "contract") — **done 2026-07-31**

Delivered: consumer contracts, direction-aware breaking-change detection,
versioning and deprecation policy, RBAC via CASL, AsyncAPI and Protobuf import,
Arazzo interchange, and traffic recording.
Summary: `../steps/2026-07-31-step-8-api-contract-testing.md`.

### 8.1 Consumer-driven contracts — **done** *(Pact-inspired)*

Record what a consumer actually depends on, verify a provider against it, and
answer "is it safe to deploy?" A schema says which shapes are legal; a contract
says which shapes someone relies on.

### 8.2 Spec drift and breaking-change detection — **done**

Diff two imported OpenAPI versions, classify changes as breaking or additive,
and gate on them.

### 8.3 Contract lifecycle governance — **done** *(Total Shift Left)*

Contracts are versioned artifacts, not documents: semantic versioning, a
documented breaking-change policy, explicit deprecation windows and migration
calendars, plus RBAC and audit logging on contract changes. CASL is already a
dependency and currently unused for this.

### 8.4 Multi-format spec support — **done**

OpenAPI 3.x and Swagger 2.0 are handled. Extend to **AsyncAPI** (event-driven)
and **Protobuf/gRPC**, which is also the natural on-ramp to Phase 12 protocol
breadth.

### 8.5 Arazzo import/export — **done**

Standards alignment for the existing workflow engine. Import/export only; do not
rebuild workflows around it while tooling is immature.

### 8.6 Traffic recording → consumer contracts — **done** *(Keploy-inspired)*

The proxy already sees every request. Capture real traffic and offer it as
review-gated draft cases and mocks.

---

## Phase 9 — Operations — **done 2026-08-01**

Delivered: scheduling with staleness-aware monitoring, dedupe-first alerting,
advanced mock virtualisation, a self-hosted runner, one credential surface with
mTLS, and RBAC enforcement with audit and production approvals.
Summary: `../steps/2026-08-01-step-9-operations.md`.

### 9.1 Scheduling and monitoring — **done**
### 9.2 Alerting — **done**

### 9.3 Mocks and service virtualisation from OpenAPI — **moved to Phase 1**

Decided 2026-07-29: built as a Phase 1 dependency, because the PR gate
(Phase 1.3) runs against mocks. The second payoff — dependent teams building
against a realistic API before the backend exists — arrives with it.

Remaining here: advanced virtualisation — **done 2026-08-01** (stateful mocks,
latency and failure injection, scenario presets).

### 9.4 Self-hosted runner for private networks — **done**

### 9.5 Centralised credential handling — **done**

Auth profiles cover bearer/basic/apiKey/OAuth2 flows. Add **mTLS**, and treat
credential storage as one vault surface across backends, contracts, and
environments.

### 9.6 RBAC, ownership, audit events, production approvals — **done**

CASL is already a project dependency and unused for run authorisation.

---

## Phase 10 — Specialised testing — **done 2026-08-01**

Delivered: bounded performance profiles with an honest distribution, passive
OWASP API checks, the authorisation persona matrix, and scanner finding
ingestion with triage and a deploy gate.
Summary: `../steps/2026-08-01-step-10-specialised-testing.md`.

### 10.1 Performance profiles and thresholds — **done**
### 10.2 API security checks (OWASP API Top 10 oriented) — **done**
### 10.3 Security finding ingestion — **done**

Import Slither/Echidna/Halmos output as a finding stream against a contract,
with lifecycle and deploy gating. Import only — analysis needs source or
bytecode and is outside the ABI-only constraint.

### 10.4 Authorisation persona matrix — **done**

Run the same suite as each role and assert the authorisation boundary — for
backends via auth profiles, for contracts via caller identity.

---

## Phase 11 — Documentation — **done 2026-08-01**

Full plan in `2026-07-29-product-documentation-plan.md`. Summary: expand the
`/docs` route to cover every tool and section, written as the app grows rather
than retrofitted at the end.

Phases 6–10 each shipped their detail page with the feature, as the plan
requires. This step added the cross-cutting references — getting started,
glossary, limits and failure codes, and the security and privacy model.
Summary: `../steps/2026-08-01-step-11-12-documentation-and-ecosystem.md`.

---

## Phase 12 — Ecosystem — **partially done 2026-08-01, by design**

Protocol expansion (GraphQL, gRPC, WebSocket, SSE), multi-chain breadth,
SSO/SCIM, residency and quotas, OpenTelemetry correlation.

**Done:** GraphQL (executable — it is HTTP underneath), trace correlation via
W3C `traceparent` without an SDK, and multi-chain breadth across eleven chains.
gRPC contracts import and diff from Phase 8; execution does not.

**Deliberately not built**, because this phase is demand-driven and building it
speculatively would guess at requirements nobody has stated: WebSocket and SSE
execution, gRPC execution, SSO/SCIM, and residency and quotas. Reasons are in
`../steps/2026-08-01-step-11-12-documentation-and-ecosystem.md`.

---

## Sequencing summary

| Phase | Theme | Why here |
|---|---|---|
| 1 | CLI + CI | unblocks every gate; closes the founding promise |
| 2 | Contract engine (ABI) | largest promise/reality gap |
| 3 | Hybrid workflows | the defensible differentiator |
| 4 | Professional reporting | makes results decision-grade |
| 5 | Navigation | usability debt compounds with surface area |
| 6 | Assertion robustness | quality of what is produced |
| 7 | AI robustness | connect the three dead routes; make drafts trustworthy |
| 8 | API contract testing | owns "contract" on the API side |
| 9 | Operations | continuous rather than on-demand |
| 10 | Specialised testing | breadth after depth |
| 11 | Documentation | continuous, formalised here |
| 12 | Ecosystem | demand-driven |

## Explicitly not doing

- Building a Solidity compiler, coverage instrumentation, or symbolic execution.
- Replacing Foundry or Hardhat for unit testing.
- A general unrestricted JavaScript runtime as the primary authoring model.
- A proprietary load engine before the functional runner is proven headless.
- Automatic production scans or mainnet writes without explicit authorisation.
