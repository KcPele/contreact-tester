# Step 10 — Specialised testing

Date: 2026-08-01
Status: done — engine, CLI, UI, and docs
Plan: `../specs/2026-07-29-testing-platform-delivery-plan.md` (Phase 10)

## What it does

Two more questions answered with the tests you already have, and one rule
shared between them: **never report a number or a clean result the evidence
does not support.**

| File | Responsibility |
|---|---|
| `lib/testing/performance/profile.ts` | 10.1 bounded profiles, ramp, distribution of work |
| `lib/testing/performance/executor.ts` | 10.1 concurrent execution through the real executor |
| `lib/testing/performance/report.ts` | 10.1 latency distribution and what it admits |
| `lib/testing/security/api-checks.ts` | 10.2 passive OWASP API categories |
| `lib/testing/security/personas.ts` | 10.4 the authorisation matrix |
| `lib/testing/security/finding-ingestion.ts` | 10.3 import, lifecycle, deploy gate |
| `modules/testing/security/*` | the Security tab |

## 10.1 A performance tool that admits its limits

This is not a load generator, and the plan is explicit that building one before
the functional runner was proven headless would be a mistake. What it is:
repeated execution of tests you already trust, under modest concurrency, so
latency comes from a distribution rather than one lucky request.

Three decisions carry the weight:

- **The same executor and the same assertions.** A separate performance mode
  that skipped assertions would report a healthy p95 for an endpoint returning
  the wrong thing.
- **Small ceilings** — twenty users, five hundred iterations. A tool that lets a
  laptop launch ten thousand virtual users is one that will eventually be
  pointed at production by accident.
- **Below 100 samples, the report says so.** A p99 of eleven requests is the
  maximum wearing a label, and presenting it beside a real p99 is how a number
  nobody should trust ends up in a decision.

Throughput is wall-clock, not summed latency — concurrency is the whole point,
and dividing by summed request time reports a rate nobody achieved. Iterations
cut short by the time limit are counted and reported rather than silently
dropped.

## 10.2 Security checks that send nothing

Every check reads endpoint documentation and responses past runs already
produced. That is a deliberate line rather than a shortcut: an active scanner
pointed at an API by somebody who has not thought about it is how a testing tool
causes an incident.

Six categories — authentication, data exposure, resource consumption, SSRF-
shaped inputs, misconfiguration, inventory. **A category with nothing to read is
reported as not assessed**, with the reason, because an empty findings list from
an API nobody exercised says nothing about the API.

The two access-control categories are deliberately absent here. They cannot be
judged without somebody first stating the expected boundary, which is what 10.4
is for.

## 10.4 The authorisation matrix

Most authorisation bugs are invisible to a single-identity suite: everything
passes as an admin, and nobody notices a member could have called the same
endpoint. The only way to see it is to run the same request as somebody who
should be refused.

A persona is an identity **plus what it should be allowed to do**. Without the
second half this would only collect status codes, and "the member got a 200" is
not a finding until somebody says it should have been a 403.

Three judgements worth stating:

- **Only `unexpected-access` is a vulnerability.** An unexpected refusal is
  usually a wrong matrix; both are reported, at different severities.
- **A 404 is not a refusal.** Hiding an object behind one is legitimate, but
  counting it as authorisation would mark a genuinely missing record as a
  passing access check.
- **An unlisted pair defaults to denied.** An endpoint nobody thought about
  should be closed, not open.

## 10.3 Findings with a lifecycle

Import Slither JSON or SARIF from Echidna or Halmos. Import only — real analysis
needs source or bytecode, outside the ABI-only constraint, and rebuilding
Slither badly would be worse than reading its output well.

The value added is **lifecycle**. A scanner re-reports everything on every run,
so raw output cannot gate a deploy: the same findings appear forever and the
gate is either always red or switched off.

- Identity is keyed on rule and location, **never the message** — messages carry
  line numbers, so keying on them would discard triage after an unrelated edit.
- Triage survives a rescan; a finding that reappears after being fixed becomes
  new again.
- Nothing is deleted. A finding that stops appearing is marked fixed, so a
  regression is visible next time.
- Accepting a risk requires a justification, and accepted risks **stay listed**.
  A suppression that disappears is one nobody revisits.

## Two bugs the live run caught

**Per-endpoint request counts were doubled.** `requests` was computed as
latency samples plus failures, but a failing case still produces a response — so
every failure was counted twice. The live run showed 20 requests overall and 30
for a single endpoint, which is what made it obvious. Now counted once.

**The CLI bundle broke entirely.** Adding `undici` for mTLS in Step 9 put a
CommonJS package inside an ESM bundle, and `tsup`'s `noExternal: [/.*/]` swallowed
the `external` setting. Every CLI command failed with *"Dynamic require of
assert is not supported"* — including commands unrelated to TLS. The exclusion
now lives in the `noExternal` pattern itself and `undici` is a real dependency
of the published package.

That second one is worth noting: it shipped in the Step 9 commit and would have
broken every CLI user. It was only caught because this step ran the built binary
again rather than trusting the previous verification.

## Verification

**Gate:** 1333 tests across 138 files, `tsc` clean, ESLint clean, `pnpm build`
and `pnpm build:cli` succeed.

**Live, through the built binary** against JSONPlaceholder:

```
Performance · Smoke (1 user, 10 passes)

  20 request(s) in 3177ms · 6.3/s
  10 failed (50.00%)
  p50 118ms · p95 292ms · p99 590ms · max 590ms
  Fewer than 100 samples — treat p95 and p99 as the slowest requests, not as percentiles.

  Slowest endpoints
    p95    292ms  post 1 wrongly expects 404 (20 request(s))
```

The 50% error rate is correct: that project contains one deliberately failing
case, and the profile counts a fast wrong answer as a failure rather than as a
good latency sample.

## Not done

- **Personas are matched by run name.** A run counts toward a persona when its
  name contains the persona's name. It works and needs no new storage, but it is
  a convention rather than a binding — a run named carelessly is attributed to
  the wrong identity.
- **The persona matrix has no editor.** Personas and rules are stored and
  evaluated, but must be seeded programmatically; there is no UI to add a
  persona or set an expectation yet.
- **No BOLA probe.** Requesting another tenant's object id as a different
  persona is the natural next check, and needs object ids the matrix does not
  currently record.
- **Performance results are not persisted.** A profile prints its report and
  ends; there is no trend over time and no threshold gating on the distribution,
  though the Step 6 run thresholds could evaluate it.
- **Echidna's native output is not parsed** — only its SARIF. Its plain JSON has
  a different shape and was not worth guessing at without a sample.
- **The security gate is not wired into CI.** `evaluateSecurityGate` decides,
  and the UI shows the verdict, but no CLI command fails a build on it yet.
