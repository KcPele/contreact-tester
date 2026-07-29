# Automated API Testing — Live Implementation Plan

Date: 2026-07-22
Status: implementation complete; awaiting user UI acceptance
Owner: primary Codex task
Related roadmap: `2026-07-22-backend-testing-automation-roadmap.md`

## Product outcome

Turn every configured backend endpoint into a reusable automated-testing
surface. A team must be able to create any number of test cases, generate a
useful baseline set for every endpoint, run one test or all tests, and inspect
durable reports showing exactly what passed, failed, or errored.

## Closure status — 2026-07-29

The current implementation wave is complete and ready for developer acceptance
testing. The two completed parallel tasks were archived; Stream A is the only
retained idle task and has no unintegrated changes.

Completed in this wave:

- Bounded, seeded comprehensive test generation for baseline, authentication,
  required-input, valid-boundary, and invalid-boundary cases.
- Structural typed request mutations with credential, unsafe-key, method,
  conflict, and size protections. Mutation cases are disabled until reviewed by
  default.
- A broad declarative assertion engine plus reusable professional templates for
  protocol, body, envelope, collection, pagination, cache, cookie, CORS,
  security, observability, lifecycle, rate-limit, resource, temporal, schema,
  latency, and payload-budget policies.
- Backend-scoped Tests, Suites/Workflows, Runs/Quality, and AI navigation. The
  user-facing AI model selector remains intentionally removed; AI uses server
  configuration.
- Viewport-bounded, scrollable dialogs and floating-panel viewport recovery.
- Portable testing-project JSON export/import with strict untrusted-input
  validation, content digests, dry-run skip/replace/rename policies, explicit
  confirmation, graph-safe remapping, and cross-backend/orphan collision
  protection. URLs, credentials, secret locators, runs, AI records, and raw
  request/response samples are excluded.
- Final static gate: 555 tests, TypeScript, ESLint, and the Next.js production
  build all pass; every TypeScript/TSX source and test file remains below 600
  lines.

Remaining before acceptance:

- User-led UI verification only: confirm deep-scroll pop-outs open in the
  viewport center; inspect the generation and assertion-template dialogs at the
  target screen sizes; and exercise project export plus skip/replace/rename
  import on a disposable backend.

The following are future enhancements, not blockers for this delivery:

- Transactional rollback if one of the four persisted stores fails while a
  confirmed project import is being committed.
- Trusted tenant loaders for live failure-explanation and coverage-gap AI
  routes.
- Accepted report baselines and upstream transport-timing evidence.

## MVP user journey

1. Open a backend and view its endpoints.
2. Generate recommended test cases for one endpoint or every endpoint.
3. Add, edit, duplicate, enable, disable, or delete any number of test cases.
4. Configure assertions without writing code.
5. Run one test, one endpoint's tests, a suite, or every test for the backend.
6. Watch queued/running/completed progress.
7. Open a report with summary counts, duration, request/response evidence,
   assertion results, and expected-versus-actual values.
8. Re-run a failed case after correcting the API or expectation.
9. Keep multiple historical runs for comparison and debugging.
10. Use the server-configured OpenRouter model to generate reviewed test
    drafts, conduct a supervised bounded run, or explain deterministic failures.

## Robustness expansion now in progress

The product is no longer limited to the original MVP assertion list. The
current implementation wave expands the deterministic engine and authoring UI
into a configurable catalogue. Every generated or manually authored check must
remain explainable, independently enableable, bounded, and safe to execute.

### Assertion catalogue

- HTTP status: exact, allowed set, forbidden value, class, inclusive range, and
  explicit protection against unexpected 5xx responses.
- Headers and cookies: exists, missing, exact value, contains, regular
  expression, content type, and safe cookie presence/value checks where the
  proxy has retained non-secret evidence.
- Body presence and values: path exists/missing, equals/not-equals, contains,
  type, string prefix/suffix/pattern/length, numeric comparison/range/approximate
  equality, and nullability.
- Collections and objects: length/size, contains member, subset, set equality,
  ordered values, uniqueness, and required-property coverage.
- Time values: valid date, before/after, within a fixed window, and freshness
  evaluated against an injected run timestamp so replay remains deterministic.
- Contracts and budgets: JSON Schema for the whole body or a subtree, response
  time, and bounded response payload size.
- Negation is supported only where it has unambiguous semantics. Invalid,
  legacy, or partially persisted assertions are normalized to a safe disabled
  form instead of crashing a run or silently passing.

### Deterministic generated-case catalogue

Generation consumes only endpoint configuration and bounded OpenAPI evidence.
It is stable and idempotent, exposes category limits, allows categories to be
enabled or disabled, and returns a reason for every unsafe or unrepresentable
case it skips.

- Success and documented behavior: happy path, every safely inducible response
  status, response schema/content type, required response properties, examples,
  latency, and payload-size guardrails.
- Authentication and authorization: missing credentials and documented 401/403
  expectations without persisting or fabricating secrets.
- Required inputs: omit each required path, query, header, cookie, or body
  property separately; never collapse distinct failures into one opaque case.
- Primitive boundaries: wrong type, null, empty string, whitespace, Unicode,
  emoji, control characters, enum members and a value outside the enum,
  min/max length, numeric minimum/maximum/exclusive bounds, and `multipleOf`.
- Collections and objects: empty array/object, min/max item and property
  boundaries, too many items/properties, duplicate array members, omitted
  optional fields, nullable values, and safe additional-property probes.
- Common API shapes: malformed/unknown UUIDs and identifiers, zero/negative/high
  pagination values, empty filters, and inert injection-shaped strings. These
  are data-validation cases, not an active vulnerability scanner.
- Protocol behavior: unsupported media type or method only when a non-mutating
  and contract-supported probe is available. Mutation, deletion, replay,
  idempotency, concurrency, load, and rate-limit cases require explicit opt-in
  safety policy and are never inferred from an endpoint name alone.
- Every negative case includes a configurable allowed error-status policy,
  optional error-envelope/schema checks, content-type checks, and the invariant
  that the service must not fail with an undocumented 5xx response.

### Unknown and adversarial edge handling

- Schema recursion, composition, unsupported formats, malformed examples,
  impossible constraint intersections, unsafe object keys, and over-budget
  schemas produce visible skips rather than exceptions or fabricated coverage.
- Combinatorial generation is pairwise/bounded by default. Exhaustive enum and
  boundary modes are opt-in with previewed case counts and hard ceilings.
- Random and property-based values use stored seeds so failures reproduce.
- Request mutation is structural and typed; arbitrary scripts are outside the
  default trust boundary.
- All reports retain the exact normalized assertion and mutation provenance,
  while credentials and disallowed bodies remain omitted or redacted.

## Original MVP scope

### Test cases and assertions

- Unlimited test cases per endpoint.
- Manual and generated test cases.
- Enable/disable without deletion.
- Assertion types:
  - exact status;
  - allowed statuses;
  - maximum response time;
  - header exists/equality;
  - body path exists/equality/type;
  - JSON-schema response validation where a schema is available.
- Expected errors count as passing when their assertions pass.
- Stable IDs so results remain connected after edits.

### Preconfigured cases

Generation should be deterministic and idempotent. Re-running generation must
not duplicate an unchanged generated case.

Generate as many applicable cases as endpoint metadata supports:

| Case | When generated | Initial expectation |
|---|---|---|
| Happy path | Every endpoint | Documented success status, otherwise any 2xx. |
| Response time | Every endpoint | Completes under a configurable default, initially 2,000 ms. |
| Documented response statuses | OpenAPI responses exist | One case per meaningful documented status/example. |
| Response body contract | Response schema/example exists | Required paths/types or schema conformance. |
| Missing authentication | Endpoint/backend uses auth | 401 or 403. |
| Missing required input | Required path/query/body values exist | 400, 404, or 422 as configurable. |
| Invalid input types | Typed OpenAPI input exists | 400 or 422. |
| Unsupported method | Imported contract allows a safe probe | 405 and optional `Allow` header. |
| Empty collection/body edge | Schema permits collections/objects | No unexpected 5xx plus documented status. |

Generation must skip unsafe or unrepresentable cases and explain why rather
than pretending complete coverage.

### Automated execution

- Run one case.
- Run all enabled cases for an endpoint.
- Run a selected suite.
- Run every enabled case for a backend.
- Configurable stop-on-failure at suite level.
- Deterministic sequential execution for the MVP.
- Explicit request timeouts and error classification.
- Each run stores the exact resolved request, bounded response, duration, and
  assertion results with secrets redacted.
- The runner must use the same endpoint request materialization and auth
  behavior as the existing Play button.

### Reports

- Run list ordered newest first.
- Summary: total, passed, failed, errored, skipped, duration, trigger.
- Filters for all/passed/failed/error/skipped.
- Per-case drilldown.
- Per-assertion expected, actual, and human-readable failure message.
- Redacted resolved request and response.
- Re-run failed case and re-run entire run.
- Delete report and clear report history with confirmation.
- Empty states and loading/running states.

## Shared domain contract

The initial shared interface lives at `lib/testing/types.ts`. Parallel tasks
must consume it instead of creating competing test/run types.

Primary entities:

- `ApiTestCase`
- `ApiAssertion`
- `ApiTestSuite`
- `ApiTestRun`
- `TestCaseRunResult`
- `AssertionResult`
- request/response evidence records

## Architecture seams

```text
Test authoring/generation
        │
        ▼
ApiTestCase + ApiTestSuite
        │
        ▼
Pure assertion evaluator ──► AssertionResult[]
        │
        ▼
Execution coordinator ─────► ApiTestRun
        │                       │
        ▼                       ▼
Existing proxy/request      Reports + run history
materialization
```

- Pure assertion evaluation belongs under `lib/testing/` and must not import
  React or Zustand.
- Test definitions and run history use separate stores so editing a test can
  never mutate historical evidence.
- Feature UI lives under `modules/backend-tests/`; reusable primitives remain
  under `components/ui/`.
- Existing endpoint Play behavior remains unchanged.
- Team/database persistence is a second wave after local execution is proven;
  interfaces must not block adding it.
- OpenRouter remains behind a server-only model gateway. AI may propose cases
  and invoke the deterministic runner through approved tools, but cannot own
  pass/fail decisions or receive secrets.

## AI automation scope

The provider, security, server-model, agent-tool, budget, record, and UI
contract lives in `2026-07-22-openrouter-ai-test-automation-design.md`.

The near-term sequence is:

1. complete and trust deterministic authoring, execution, and reports;
2. add a server-only OpenRouter gateway and normalized model catalogue;
3. use a server-configured OpenRouter model while model selection is paused;
4. generate schema-validated draft tests that require review;
5. let a supervised agent invoke only typed, policy-checked runner tools;
6. keep AI activity, cost, and provenance beside—not inside—test outcomes.

Primary-task UI ownership covers the global Testing navigation, backend-level
Tests/Suites/Runs tabs, AI Runner surfaces, responsive layouts, accessible
interaction, and context-preserving routes. Model-selection UI is explicitly
paused; new AI features must use server configuration without restoring it.

## Parallel work board

This table is updated by the primary supervising task after every audit.

| Stream | Current task | Status | Last audit | Next task |
|---|---|---|---|---|
| A — retained | Versioned portable testing-project manifests | completed; retained idle | Manifest engine integrated as `1c693ca`; deterministic export, strict validation, digest verification, dry-run conflict planning, graph-safe import, and absolute secret/raw-sample boundaries passed the final audit | Remain idle until the primary task or user assigns the next isolated feature |
| B — archived | Seeded OpenAPI valid/boundary/invalid value generation | completed and archived | Boundary generator integrated as `5f9eeaf`; 507 main tests passed after integration | None; task archived after completion per user direction |
| C — archived | Reusable professional assertion-template catalogue | completed and archived | Assertion templates integrated as `b56269e` and exposed in authoring as `bd9fe3a`; AI analysis route factories remain fail-closed pending trusted tenant loaders | None; task archived after completion per user direction |

## Primary integration board

| Area | Status | Current behavior | Next integration |
|---|---|---|---|
| Global navigation | implemented | Responsive active Testing link and backend-aware Tests/Suites/Runs/AI workspace routes; AI exposes policy, budget, privacy, and draft controls while model selection is paused. | User acceptance only. |
| Test execution | implemented, static verification passed | Run one case, one endpoint, suites, all enabled backend cases, or a multi-row workflow through the same proxy/auth path, with environment/data/secret templates, visible progress/cancel controls, timeouts, conservative retries, bounded evidence, extraction chaining, conditions, safe setup/teardown behavior, and structural generated mutations. | No remaining work in this delivery. |
| Reports wiring | implemented, final UI verification deferred | Completed runs are persisted as immutable redacted reports; run/case re-run, filtering, deletion, cURL replay, JSON/JUnit/HTML exports, latest-run comparison, p50/p95 trends, flaky-test evidence, and endpoint/OpenAPI coverage are connected. | Add accepted-baseline controls and direct links from regressions to detailed evidence. |
| Proxy evidence | implemented, verification pending | Test responses include upstream headers, with `set-cookie` redacted server-side. | Add transport timing when the runner supports it. |
| Backend page | implementation complete | Backends, endpoints, tests, suites/workflows, runs/quality, and AI are separated into developer-oriented workspace routes. Every declarative assertion has grouped typed authoring controls. The generation dialog previews bounded seeded baseline/auth/required/valid/invalid cases with category switches, negative-status policy, latency/payload budgets, and review-safe disabled mutation cases. A grouped template picker applies validated policy patterns. Project transfer exposes credential-free export and confirmed dry-run import. | User-led responsive and workflow acceptance. |

## File ownership for parallel wave 1

### Stream A — engine

Owns:

- `lib/testing/assertions.ts`
- `lib/testing/runner.ts`
- focused tests beside those files

Must not edit UI or stores.

### Stream B — authoring and generated cases

Owns:

- `lib/stores/api-tests-store.ts`
- `lib/testing/generate-cases.ts`
- `components/backend-tests/test-case-*`
- focused tests for generation/store logic

May add one integration point in `components/backends/backend-detail.tsx`.
Must not implement reports or the execution engine.

### Stream C — reports and history

Owns:

- `lib/stores/test-runs-store.ts`
- `components/backend-tests/test-reports-*`
- focused tests for summary/filter/history logic

May add a reports entry point under the backend detail. Must not implement the
assertion evaluator or test authoring forms.

## Acceptance criteria for wave 1

- All new pure logic has focused Vitest coverage.
- TypeScript and ESLint pass in every task before handoff.
- Stores are persisted through the repository's safe storage helper.
- No component exceeds 600 lines or mixes the three streams.
- No secret-bearing backend token is copied into a test definition or report.
- Generated tests are deterministic and duplicate-safe.
- Reports are immutable snapshots, not live references to endpoint/test state.
- Existing endpoint Play and Swagger import tests remain green.

## Audit checklist

The supervising task reviews every completed stream for:

1. compliance with `AGENTS.md` and `claude.md`;
2. adherence to the shared type contract;
3. accidental file overlap with another stream;
4. deterministic behavior and stable IDs;
5. secret leakage in persistence or reports;
6. request/response size and error handling;
7. meaningful focused tests, not only happy-path snapshots;
8. accessibility and mobile behavior for UI work;
9. preservation of existing endpoint and collaboration behavior;
10. clean commit suitable for supervised integration.

## Integration order

1. Merge Stream A engine.
2. Merge Stream B authoring/generation, resolving only against shared types.
3. Merge Stream C reports/history.
4. Primary task wires the execution coordinator to the two stores and UI.
5. Run focused tests, full test suite, TypeScript, ESLint, and production build.
6. Perform two-axis code review against this document and repository standards.

## Planned wave 2

After wave 1 audits, keep all three tasks active with different next work:

- Stream A: request variants, auth suppression, required-input mutation,
  explicit timeout/cancellation, response redaction, and bounded artifacts.
- Stream B: suites, select-all/bulk generation, duplicate/enable controls, and
  assertion form improvements.
- Stream C: live execution progress, report drilldown, failure filters, re-run,
  deletion/retention controls, and summary trends.

After one stream completes and passes audit, its next isolated assignment may
start the OpenRouter server foundation (gateway types, catalogue normalization,
or model policy) while the primary task retains all navigation and AI UI work.

## Progress log

| Time | Event |
|---|---|
| 2026-07-22 | MVP scope, shared domain contract, parallel seams, acceptance criteria, and audit process defined. |
| 2026-07-22 | Shared foundation committed as `9a046f2`. Three GPT-5.6-sol/medium worktree tasks dispatched for engine, authoring/generation, and reports/history. |
| 2026-07-22 | Reconfirmed clean module boundaries and the strict under-600-line rule with all three tasks. Added the researched OpenRouter AI automation design and reserved top-level Testing/AI navigation for the primary task. |
| 2026-07-22 | Stream A Wave 1 passed supervisor audit and 26 focused tests, then was integrated as `64f7870`. Stream A immediately began request variants, timeout/cancellation, bounded evidence, and redaction hardening. |
| 2026-07-22 | Stream B Wave 1 passed supervisor audit and 13 focused tests, then was integrated as `2009e22`. Primary fixed integer-type editor parity; Stream B immediately began suites and bulk test management. |
| 2026-07-22 | Stream C Wave 1 passed supervisor audit and 7 focused tests, then was integrated as `4ed7a99`. Stream C immediately began the server-only OpenRouter gateway, catalogue, and model-policy foundation. |
| 2026-07-22 | Primary integration added responsive Testing navigation, backend-context routes, one/endpoint/all execution, existing proxy/auth reuse, response-header evidence, report persistence, and re-run wiring. Focused TypeScript and ESLint checks passed; full integration verification remains pending. |
| 2026-07-22 | Stream A Wave 2 passed supervisor audit: deterministic request variants, conservative auth/cookie removal, bounded secret-redacted evidence, typed timeout/cancellation, and immutable snapshots. Integrated as `fd5a67b`; primary replaced provisional UI-runner mutations, forwarded abort signals through the proxy client, and verified 48 focused engine tests plus TypeScript/ESLint. Stream A immediately began Wave 3 progress/retry/extraction/setup-teardown primitives. |
| 2026-07-22 | Stream B Wave 2 passed two-axis review and 14 focused tests, then was integrated as `4683aa1`. Primary replaced the Suites placeholder, connected ordered suite execution and stop-on-failure to the real runner, and browser-verified suite creation, ordering, execution, skipped-after-failure behavior, and the resulting report. Stream B immediately began Wave 3 data-driven environments and variable templates. |
| 2026-07-22 | Primary added portable report artifacts: full redacted JSON evidence, standards-shaped JUnit XML for CI, and a self-contained readable HTML report. Serializer safety/escaping checks, TypeScript, ESLint, and browser UI verification passed. |
| 2026-07-22 | Primary added deterministic, shell-safe cURL replay commands to request evidence. Commands use the already-redacted immutable request snapshot; focused quoting tests and an in-browser clipboard/toast check passed. |
| 2026-07-22 | Primary fixed a suite-hydration ordering edge case found during integration audit: valid persisted case membership is retained when endpoint metadata has not hydrated yet, while duplicates and missing cases are still removed. The store regression suite now covers this refresh sequence. |
| 2026-07-22 | Stream C OpenRouter foundation passed two review rounds and 38 focused tests, then was integrated as `a00e27a`. Primary added the backend-scoped AI model catalogue/settings surface with capability filtering, budgets, privacy defaults, and server-configuration guidance. Stream C immediately began schema-validated draft generation. Per user direction, further browser/UI verification is deferred until all active feature waves are integrated. |
| 2026-07-22 | Stream A Wave 3 passed audit with 75 focused tests and was integrated as `b67a45f`: typed progress, correct external cancellation, bounded status retries, attempt history, response extraction, immutable variables, and safe setup/test/teardown orchestration. Primary connected progress, cancel controls, and conservative 429/503 retry behavior to test and suite execution; focused engine tests, TypeScript, and ESLint passed. Stream A immediately began comparison, baseline, trend, flake, and coverage analytics. |
| 2026-07-22 | Stream B Wave 3 passed audit with 21 focused tests and was integrated as `8821b05`: named backend environments, public variables, reference-only secrets, explicit `env`/`data`/`secret` templates, stable data rows, and CSV import/export. Primary exposed environments and data under Suites and connected active-environment plus backend-token reference resolution to every manual test/suite run. Twenty-six focused tests, TypeScript, ESLint, diff hygiene, and file-size checks passed. Stream B immediately began workflow authoring. |
| 2026-07-26 | Preserved Wave 4 work was reconciled onto the user-refactored module layout. Analytics landed as `a6fbbed` + `45211dd`; schema-validated review-only AI drafts as `5a52704`; workflow authoring as `560c511`. Forty-one focused integration tests and TypeScript passed after the merge. |
| 2026-07-26 | Per user direction, model-selection UI remains paused, all dialogs now inherit a viewport-safe maximum height and scrolling boundary, and browser/UI testing remains deferred until active feature streams are complete. Streams restarted on GPT-5.6-sol/medium for comprehensive assertions, executable workflows, and supervised AI tools. |
| 2026-07-26 | Primary connected the audited analytics to a Runs → Quality view with pass/failure trends, p50/p95 latency, latest-run regression/fix comparison, flaky-test confidence, and operation/status/negative/live coverage. Seventeen focused analytics tests, TypeScript, ESLint, and file-size checks passed; browser verification remains intentionally deferred. |
| 2026-07-26 | Primary expanded Swagger/OpenAPI import evidence for robust generation: endpoints now retain bounded parameter, request-body, and response schemas (required fields, enum, format, length/range, array, composition, and related constraints) with local-reference resolution, recursion/size limits, and unsafe-key removal. A value-free endpoint-to-AI operation adapter reuses the same evidence without credentials. Seventeen focused parser/adapter tests, TypeScript, ESLint, and the under-600-line gate passed. |
| 2026-07-26 | Primary connected AI draft generation without restoring model selection: developers choose an endpoint and customizable coverage goals, review bounded evidence-grounded drafts, inspect assertions/risk/safety/provenance, and explicitly approve selected cases into the test catalogue as disabled. Approval provenance is separately bounded and persisted without prompts, bodies, or credentials. Eighteen focused AI tests, TypeScript, ESLint, diff hygiene, and file-size checks passed. |
| 2026-07-26 | Stream B executable workflows passed standards/spec audits and were integrated as `f5e9b34`: enabled data rows, environment and secret preflight, ordered setup/test/teardown, conditions, extraction chaining, retry/cancellation, safe teardown, global stop-on-failure, redacted errors, and durable workflow/iteration evidence now use the shared transport. Forty-three focused tests and a production build passed. |
| 2026-07-26 | Stream A comprehensive declarative assertions passed standards/spec audits and were integrated as `8891a8f`. Primary resolved workflow-aware just-in-time assertions while preserving deterministic injected time. The merged application passed 354 tests, TypeScript, and full lint. |
| 2026-07-26 | Primary added grouped typed authoring controls for every declarative assertion kind, automatic migration of legacy assertions on edit, invalid-input retention for correction, and normalized persistence. One hundred twenty focused assertion/editor/coverage tests, TypeScript, lint, and the under-600-line gate passed. |
| 2026-07-26 | Stream C supervised AI tools passed standards/spec/security audits and were integrated as `d4b56b0`: versioned tools, exact backend/test/endpoint/method/suite scope, expiring server-scoped confirmations, frozen run grants, budgets, cancellation, bounded/redacted evidence, immutable activity, and a safe unconnected route default. No model-selection UI or live execution was added. |
| 2026-07-26 | Primary closed two integration gaps before broader generation: team endpoint sync now retains bounded parameter/request/response schema evidence and rejects unsafe/oversized metadata; floating panels now recover stale off-screen coordinates, recenter stranded title bars, clamp drag/resize below the header, and cap their viewport height. |
| 2026-07-29 | Structural request mutations were integrated as `34a0296`: generated/manual cases can now compose bounded typed changes for precise path/query/header/cookie/body targets while credential, prototype, unsafe-method, conflict, and size boundaries fail closed. |
| 2026-07-29 | The audited deterministic OpenAPI boundary generator was integrated as `5f9eeaf`, then its task was archived. Seed-replayable valid/invalid values cover representative data, enums/constants, strings/formats, numeric limits, nullability/types, arrays, objects, and safely representable composition with explicit skips for malformed or unsafe schemas. |
| 2026-07-29 | Primary composed baseline behavior, authentication, individual required-input omissions, seeded valid boundaries, and seeded invalid boundaries into a customizable generation modal. It previews counts/skips, caps output at 250, keeps mutation cases disabled until review by default, and attaches documented schema/content-type plus latency/payload/no-unexpected-5xx assertions. |
| 2026-07-29 | The audited assertion-template catalogue was integrated as `b56269e`, connected to the test-case editor as `bd9fe3a`, and its task was archived. Developers can now apply bounded reusable backend policies without re-authoring low-level assertions; repeated application updates stable template assertions instead of duplicating them. |
| 2026-07-29 | The portable testing-project manifest engine was integrated as `1c693ca`: deterministic canonical JSON, content-digest verification, strict bounded validation, skip/replace/rename dry runs, graph-safe reference remapping, pathname-only endpoint contracts, opaque base-URL references, and value-free schema evidence. Runs, AI records, credentials, secret locators, raw request/response samples, and value-bearing schema examples/defaults/enums/constants remain outside the format. |
| 2026-07-29 | Added the backend Testing project transfer surface over the portable manifest APIs: credential-free scoped exports, bounded untrusted JSON validation, skip/replace/rename dry-run previews, explicit confirmed application, cross-backend collision protection, and viewport-safe responsive dialog behavior. |
| 2026-07-29 | Integrated project transfer as `1436c5c` and corrected its strict mutation-plan/store collection typing as `841f293`. The serial final gate passed 555 tests, TypeScript, full ESLint, the Next.js 16.2.9 production build, diff hygiene, and the under-600-line rule. Per user direction, the deferred browser pass was stopped; UI acceptance is now owned by the user. |
