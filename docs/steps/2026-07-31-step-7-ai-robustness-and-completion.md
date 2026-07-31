# Step 7 — AI robustness and completion

Date: 2026-07-31
Status: done — engine, routes, UI, and docs
Plan: `../specs/2026-07-29-testing-platform-delivery-plan.md` (Phase 7)

## What it does

The AI side was a complete engine wired to nothing. Three routes failed closed
with `configuration_error`, every failure collapsed into one generic message,
and the acceptance metric was unmeasurable by construction. Phase 7 connects all
of it and adds the parts that make generated tests trustworthy rather than
merely plentiful.

| File | Responsibility |
|---|---|
| `lib/ai/failure-reasons.ts` | 7.1 the closed reason vocabulary |
| `app/api/ai/error-response.ts` | one AI error shape for every route |
| `lib/ai/client-error.ts` | the client half of a failure |
| `lib/db/schema.ts` (`test_runs`, `testing_projects`) | the evidence mirror |
| `lib/testing/ai/evidence-store.ts` | team-scoped loaders |
| `lib/testing/ai/project-operations.ts` | project → value-free coverage metadata |
| `lib/testing/ai/analysis-runtime-service.ts` | 7.2 explain-failure, coverage-gaps |
| `lib/testing/ai/agent-executor.ts` | 7.2 the agent's eight tools |
| `lib/testing/ai/agent-policy-builder.ts` | scope derived, never declared |
| `lib/testing/ai/agent-runtime-service.ts` | 7.2 the supervised agent |
| `lib/testing/self-healing.ts` | 7.3 repairs as reviewable diffs |
| `lib/testing/ai/draft-telemetry.ts` | 7.4 acceptance, edit rate, cost |
| `lib/testing/ai/contract-operation.ts`, `contract-draft-*` | 7.5 ABI drafting |
| `lib/testing/suite-audit.ts` | 7.6 the periodic review |

## 7.1 Saying what actually failed

`model_unavailable` covered both "that model does not exist" and "no endpoint
for that model supports structured output" — two problems with completely
different fixes. Telling them apart cost a full debugging session on
2026-07-29.

Failures now carry a **closed vocabulary** of reasons derived from our own
policy decisions. Provider text is never forwarded: an upstream message can name
internal endpoints, quota details, or echo prompt content.

Two judgements are worth stating:

- **`policy_blocked` gets no default reason.** It covers both our own contract
  validation and a provider privacy rejection. Picking one would be a confident
  wrong answer, so each throw site states its own or says nothing.
- **Only unambiguous upstream statuses map to a reason.** 403 with our privacy
  routing means no endpoint satisfied it; 402 is the account, not this
  request's budget.

## 7.2 The three routes

### The blocker nobody had solved

All three needed a **team-scoped evidence loader**, and there was nothing
server-side to load: runs and tests live in the browser. A client that supplies
its own evidence can ask the model about anything it likes, which would make
"team-scoped" a comment rather than a control.

So evidence is mirrored. Two tables, both team-scoped:

- `test_runs` — completed runs only, pruned per backend, re-validated on read.
- `testing_projects` — **the portable manifest**, reused deliberately. It is
  already stripped of base URLs, tokens, secrets, samples, and runtime evidence,
  so the coverage loader inherits those guarantees instead of restating them and
  eventually drifting from them.

Mirroring never blocks: a run that finished is not reported as failed because a
mirror write did not land.

### explain-failure

Reads one run by id, scoped to the team, with `completedAt` as a staleness
check — the run explained must be the exact one the reader is looking at. Output
separates **grounded facts from hypotheses**, each with citations and a
confidence label. That separation is the feature; collapsing it would turn a
guess into a finding.

### coverage-gaps

Gaps are computed deterministically by the taxonomy. The model only orders them
and says why. The client computes the snapshot hash with the same function the
server uses, and the server rejects a mismatch — so an analysis can never be
produced against a project that has since changed.

### runs — the supervised agent

Scope is **derived from the stored project**, not declared by the request: a
request cannot add an endpoint to its own allowlist because the allowlist is not
in the request. Only enabled tests are reachable — a disabled case is one
somebody chose not to run, and the agent does not overrule that. Safety is
inferred pessimistically, so an unknown method defaults to needing approval.

Approvals carry only a confirmation id. Who approved, when, and for how long are
stamped from the session and the server clock. A forged id unlocks nothing,
because the id is derived from the exact run arguments.

Execution reuses the same control-run path a pipeline uses, and is available
only when the server has a target configured. Without one the run tool fails
closed with a reason rather than inventing a destination.

## 7.3 Repairs, proposed and never applied

Confidence is **repetition across recent runs, not a model's opinion**. A value
stable for three runs is a contract change; a value that differs every run is a
flaky test, and proposing a new expectation for it would bake the flake in — so
that case proposes nothing and is counted as unstable.

A proposal whose assertion has been edited since it was computed is skipped
rather than forced.

## 7.4 The metric Step 4 had to remove

Step 4 built an acceptance KPI and then deleted it: only approvals were
persisted, so approved ÷ generated computed to 100% forever. The missing half is
now recorded — every generation, keyed by request id so a re-render cannot
inflate the denominator.

Only counts and provenance are kept, never draft bodies: a rejected draft's
content is not evidence of anything and would grow without bound. The panel
reports acceptance, edit rate, cost per accepted case, and **the spend that
bought nothing**, because attributing cost only to accepted work hides the true
price of a generator nobody trusts.

## 7.5 Contract drafting

Structurally identical to HTTP drafting — same policy check, same budgets, same
review gate, same provenance — because trustworthiness comes from those, not
from the target being an API or a chain.

Every difference is a narrowing. Only `view` and `pure` functions are described.
Every proposal is read-only, anonymous, at `latest`, and saved disabled. Output
is validated **against the ABI it was given**, so a well-formed case naming a
function the contract does not declare is rejected rather than repaired.

Numeric bounds travel as decimal strings: a float would silently lose the low
bits of a uint256.

## 7.6 The periodic audit

Generation makes tests cheap to add, and cheap-to-add tests accumulate. Seven
findings, each phrased as a question rather than an instruction, and nothing is
deleted. "Never failed" is reported only once there is enough history for it to
say something about the test rather than about the history.

## A second defect, found by writing the docs

`.env.example` still advertised `moonshotai/kimi-k2` — the exact model whose
missing structured-output support caused the 2026-07-29 debugging session — and
listed none of the AI settings.

Worse, `readAiAnalysisConfig` delegates to `readSupervisedAgentConfig`, which
**required** `OPENROUTER_AGENT_MODEL`. So on a fresh install all three routes
this step connected threw "Supervised AI agent server configuration is invalid",
including explain-failure and coverage-gaps, which use no tools at all — an
error naming a setting that had nothing to do with the failure.

The agent model now falls back to `AI_DEFAULT_MODEL` and then to a
structured-output-capable default, so one variable configures everything. An
explicit allowlist is still enforced.

## A defect found while verifying

**The test suite was running twice.** `next build` copies sources into
`.next/standalone`, and `vitest.config.ts` had no exclude, so every test ran
once from source and once from a stale build artifact. Every count reported
since builds began was roughly doubled, and the stale copy started failing as
soon as source moved on.

`vitest.config.ts` now excludes `.next`, `dist`, and `node_modules`. **Step 6's
reported "2268 tests" was really ~1134**; that document has been corrected.

## Verification

**Gate:** 1205 tests across 130 files (real count, no duplication), `tsc` clean,
ESLint clean, `pnpm build` succeeds.

**Reason plumbing** exercised through the real generation path: a model listed
without `structured_outputs` produces `structured_output_required` and *not*
`model_not_listed`; an empty catalogue produces the opposite. That is the exact
2026-07-29 failure, now self-explaining.

**Evidence derivation** verified end to end from a real exported manifest: the
derived operation path is `/posts/{id}` with origin and query stripped, the
snapshot hash is stable across identical exports and changes when the project
changes, and a manifest for another backend is refused.

**Contract drafting** verified against a real ERC-20-shaped ABI: `transfer` is
excluded with its reason, tuple arguments expand to dotted paths, and output
naming an undeclared function, an unknown argument, an invented citation, or a
state-changing safety is rejected.

## Not done

- **No live end-to-end AI call was made.** Everything is verified against the
  real code paths with a stubbed gateway; a live run needs an OpenRouter key
  and spends money, which is your call rather than mine.
- **The new tables need `pnpm db:push`.** This repo has no migration files —
  `drizzle/` is empty and the workflow is push-based — so `test_runs` and
  `testing_projects` do not exist until that runs.
- **Agent execution needs a server-side base URL.** Without `CT_BASE_URL_*` for
  the backend, `run_test_cases` fails closed. Every other tool works.
- **Approvals are not persisted.** A confirmation is granted and resumed within
  one browser session; closing the tab loses it. Nothing is left half-applied,
  but a long-running approval flow across sessions is not supported.
- **Self-healing covers assertions with a promotable value only.** Kinds with
  nothing to adopt are counted as unsupported rather than guessed at.
- **The suite audit is not scheduled.** It computes on view. Actual scheduling
  belongs with the Phase 9 operations work.
