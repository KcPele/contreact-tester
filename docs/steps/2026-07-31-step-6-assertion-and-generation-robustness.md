# Step 6 — Assertion and generation robustness

Date: 2026-07-31
Status: done — engine, CLI, UI, and docs
Plan: `../specs/2026-07-29-testing-platform-delivery-plan.md` (Phase 6)

## What it does

A suite of green cases can still be worthless. It can pass because nothing was
measured, cover only the statuses somebody remembered to document, and report
failures nobody can act on. Six features attack those separately.

| File | Responsibility |
|---|---|
| `lib/testing/aggregate-assertions.ts` | 6.2 run-level thresholds |
| `lib/testing/aggregate-schema.ts` | one validator for store, manifest, CLI |
| `lib/testing/undocumented-behaviour.ts` | 6.3 drift no assertion catches |
| `lib/testing/shrink.ts` | 6.1 minimise a failing request |
| `lib/testing/generation/stateful-sequences.ts` | 6.4 lifecycle workflows |
| `lib/testing/assertion-suggestions.ts` | 6.5 suggest and promote |
| `lib/testing/assertion-bulk.ts` | 6.5 one edit across many cases |
| `lib/testing/spec-quality*.ts` | 6.6 the spec gate |
| `lib/cli/run-analysis.ts`, `lint-command.ts` | the same checks headlessly |
| `modules/testing/quality-*.tsx` | dashboard panels |
| `modules/backends/swagger-quality-summary.tsx` | the score at import time |
| `modules/backend-tests/assertion-*`, `stateful-*`, `test-report-shrink` | authoring surfaces |

One rule runs through all six: **nothing reports a pass because it could not
take a measurement.** An unmeasurable threshold, an endpoint that documents no
responses, and a spec with nothing to check each say so instead of counting as
success.

## 6.2 Thresholds over the run

A per-case latency assertion answers "was this request fast", which one slow
outlier fails and one fast outlier hides. Thresholds are authored once per
backend and evaluated after the run: pass rate, error rate, latency percentile,
slowest, mean, throughput, run duration, failure count, and a ceiling on
undocumented findings.

Percentiles are **nearest rank**, never interpolated — a failure message that
names a budget must be able to name a duration some request really took.
Quarantined cases are excluded from rates, so the number matches what the gate
counts. A threshold can be scoped to named endpoints, because a report export
and a search endpoint do not share a budget.

They travel in the exported project. That is the point: a pipeline gates on the
criteria the team agreed on rather than on flags a pipeline author remembered.

## 6.3 Behaviour the spec never documented

Every assertion checks what somebody thought to write down. This checks the
opposite direction. Four findings: undocumented status, undocumented content
type, undocumented field, missing documented field.

Three judgements make it usable rather than noisy:

- **A lone `default` response does not document every status.** Otherwise a spec
  could declare `default` once and claim total coverage.
- **An open schema is documentation, not drift.** `additionalProperties: true`
  says extra fields are expected, so they are not reported.
- **A field in any `oneOf` branch is documented.** Unions describe alternatives.

## 6.1 Minimising a failure

An unshrunk generated failure is a transcript; a minimal one is a bug report.
Reductions are enumerated from the request that actually failed, applied all at
once as a fast path, then greedily one at a time — the result is one-minimal.

The safety property is the **failure signature**: a reduction is kept only when
the same assertions still fail. Without it, shrinking cheerfully reduces a 422
into a 404 and reports a different bug. Credentials are never removed
(authorization, cookies, credential query names, credential body keys) because
removing one shrinks an authorization failure into an authentication one, and a
required body field is weakened to a simpler value rather than dropped.

Shrinking runs after the verdict is decided, so it can never turn a pass into a
failure.

## 6.4 Lifecycle sequences

Isolated cases only test what an endpoint does to a resource somebody else
created. The generator pairs `/things` with `/things/{id}`, extracts the created
identifier once, and binds it into every later step through a path mutation.

**The delete runs in teardown**, marked safe after cancellation. A sequence that
leaks a row on every failure poisons the environment it runs in. The read-back
after delete is only generated when the read documents a 404 — otherwise the
absence is stated as a warning rather than asserted as a guess.

Warnings appear before the create button: an assumed identifier field, a missing
DELETE, a read with no documented 404. Those change whether the sequence is safe
to run against a shared environment, which is a decision to make beforehand.

## 6.5 Authoring ergonomics

Suggestions are read from the response the case actually received, not from the
spec — generation already covers the spec, and the gap between the two is the
interesting part. **A volatile value is proposed as a type, never as an
equality**; a suggestion that goes red tomorrow teaches people to ignore
suggestions. Each proposal names the coverage dimension it would close.

"Use actual" adopts an observed value and narrows an existence or type check
into an equality in the same click. A promoted latency budget is re-derived with
headroom rather than pinned to the observed duration.

Bulk edits preview from the same function that performs the write, and name
every case that will be skipped and why — the failure mode of a bulk edit is not
"it broke something", it is "it quietly missed two".

## 6.6 The spec gate

Twelve rules graded by consequence: an `error` means tests from this operation
will be wrong or absent, a `warning` means they will be thin, an `info` means a
reader is slowed down. Weights are 3/2/1, and a rule that cannot apply is
excluded from the denominator — penalising a GET for documenting no request body
would make the score a measure of shape.

The status checklist is narrowed per method and treats success alternatives as a
group, so a DELETE returning 204 has not skipped documenting 200.

The score appears in three places, which is what the plan's "on import and on
every PR" asks for: the OpenAPI import preview (before anything is generated
from the spec), the Quality tab beside coverage, and the CLI. The import preview
scores the whole document rather than the selected operations — the score is a
property of the spec and must not move as checkboxes are ticked.

`contract-tester-cli lint` gates on it. It deliberately **skips descriptions,
parameter descriptions, and examples**: a committed project excludes them by
design, and a gate that fails for a reason nobody can fix is a gate that gets
deleted.

## A bug this step uncovered and fixed

**Quarantine never reached the exported manifest.** Step 4 added the field to
the type, the adapter, the canonical digest, and the validator — but not to
`exportTestingProject`, which builds its own literal. Every export silently
dropped it, so CI ran cases the dashboard had excluded.

The root cause was the same drift noted in Step 3: the list of optional content
keys existed in three hand-maintained copies. It is now one exported constant
(`OPTIONAL_CONTENT_KEYS`) used by the canonical content, the validator, and the
importer, and export carries both quarantine and thresholds with a regression
test that the digest covers them.

Import **replaces** gate policy rather than merging it. A union of two versions
produces a policy nobody approved, including re-quarantining a case the
committed project deliberately released.

## Verification

**Gate:** `tsc` clean, ESLint clean, `pnpm build` and
`pnpm build:cli` succeed, no file over 600 lines.

> **Correction (Step 7).** This section originally reported 2268 tests. That
> number was inflated: `next build` copies sources into `.next/standalone` and
> `vitest.config.ts` had no exclude, so the whole suite ran twice. The real
> figure was roughly half. `vitest.config.ts` now excludes build output.

**Live, through the built binary** against JSONPlaceholder:

```
  1/2 passed · 1 failed · 0 errored · 0 skipped

  Run thresholds
    PASS  p95 under 3s        p95 967ms over 2 response(s); budget 3000ms.
    FAIL  No undocumented behaviour   4 undocumented finding(s); ceiling 0.

  Undocumented behaviour
    The response returned "userId", which the 200 schema does not document.
EXIT=1
```

The threshold failed the build on a run where every documented assertion that
was supposed to pass, passed — which is the whole point of a run-level gate.

**Spec lint, live:** 84.6% (good), one warning naming the five checklist
statuses the operation leaves undocumented; `--min-score 90` exits 1.

**Shrinking, live over real sockets** against a local server that fails only
while `token=keep` is present: 4 reductions applied in **1 request**, minimal
request `GET /search?token=keep` with every header removed and the one query
parameter that matters kept.

## Not done

- **Headless requests carry almost nothing to shrink.** The portable project
  excludes request bodies, query values, and headers as value-bearing evidence,
  so `--shrink` usually reports "already minimal" in CI while browser shrinking
  reduces fully. See the finding below.
- **A headless run cannot send a request body at all.** Exporting a POST case
  and running it in CI errors with "the resolved request has no body", because
  `PortableEndpointDefinition` carries a body *schema* but never the authored
  body. Query values and headers are dropped the same way. This is a Step 1
  design decision, not a Step 6 regression, but it means CI can currently only
  run request-shaped-by-schema GETs. It needs its own decision about what counts
  as evidence versus test input.
- **Undocumented-behaviour findings are not exported** in the JSON, JUnit, or
  SARIF reporters — only in the CLI output and the dashboard.
- **Thresholds have no custom editor.** Suggested thresholds can be added,
  toggled, and removed; editing a budget means removing and re-adding it.
- **Stateful sequences are single-resource.** A nested collection is generated
  independently rather than as a child of the resource it belongs to, so a
  sequence never creates a parent to hang a child from.
- **No dark-mode validation**, unchanged from Step 4: the app still has no dark
  theme to validate against.
