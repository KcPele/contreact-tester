# Steps 2b–2e — Contract Assertions, Execution, Generation, Invariants

Date: 2026-07-29
Status: done — **Step 2 complete**
Plan: `../specs/2026-07-29-testing-platform-delivery-plan.md` (Phase 2.2–2.5)
Follows: `2026-07-29-step-2a-contract-case-model.md`

## What was already in place

Sub-steps 2b (assertions), 2c (execution), and 2d (generation) were built in an
earlier session and were sitting uncommitted. This session verified them, fixed
what was broken, and built 2e from nothing.

- **2b — assertion families.** All seven families from the plan are implemented
  in `lib/testing/contract-assertions.ts`: return value, revert behaviour,
  events, state delta, gas, receipt, and static ABI shape. 30 assertion kinds.
- **2c — safe execution.** `contract-execution.ts` plus `contract-runner.ts`:
  simulate-by-default, a per-run write opt-in that skips write cases with a
  stated reason rather than failing them, per-environment RPC override
  (`contract-rpc-store.ts`), and decoded revert reasons in evidence.
- **2d — deterministic generation.** `contract-generate.ts` produces view
  snapshots, type-boundary inputs, access-control probes, payable probes, and
  ABI risk findings, with explicit skips. Wired to `generate-baseline-dialog.tsx`.

## 2e — Invariants (built this session)

An invariant is a property that must hold after *every* step of a run. This is
the highest-value idea transferable from Foundry/Echidna and is fully achievable
ABI-only: each probe is a plain `view` read, and the rule compares decoded
results.

| File | Responsibility |
|---|---|
| `lib/testing/contract-invariants.ts` | pure rule evaluation + probe history |
| `lib/testing/contract-runner.ts` | baseline pass, per-step probe reads, result attribution |
| `modules/contract/utils/invariant-form.ts` | authoring shape → engine rule |
| `modules/contract/hooks/use-contract-invariants.ts` | suite resolution, probe candidates |
| `modules/contract/invariants-panel.tsx` | UI in the contract Tests tab |

Six rule kinds: `equals`, `compare`, `sum-equals`, `boolean`, `unchanged`,
`monotonic`. Operands name a probe key or a literal prefixed with `=`, so
`totalSupply() <= 1000000` needs no second probe.

### Decisions that matter later

**Invariants live on a suite, not a case.** They are sequence-scoped by
definition. Contracts get one implicit suite created on first use so a user
never has to create one first.

**`unchanged` compares against the baseline; `monotonic` against the previous
step.** A baseline pass runs *before* the first case, so a rule never compares a
value against itself. Both behaviours are pinned by test, including that a value
which drifts and returns still satisfies `unchanged`.

**Probes execute through the same executor as test cases** — a synthetic `read`
case — so coercion, path resolution, and error handling cannot diverge from a
test case reading the same function.

**Probes must be view or pure.** A probe pointing at a state-changing function
fails loudly rather than executing it. A probe whose function has left the ABI
reports that instead of passing silently.

**A failed probe read does not poison history**, so one RPC blip cannot cause a
cascade of false monotonicity breaks on later steps.

**`AssertionResult["kind"]` gained a result-only `"contract-invariant"`
literal.** Invariants are authored on a suite, so they are deliberately absent
from the authorable assertion union; they still render in the existing report
surface with no special handling.

## Fixes made to the inherited work

- Seven `tsc` errors in the untracked `contract-generate.test.ts`
  (possibly-undefined finds) — replaced with explicit throws so a missing case
  fails with a useful message rather than a type assertion.
- `run-comparison.ts` widened its `beforeKind`/`afterKind` to
  `AssertionResult["kind"]` instead of restating the union, which had already
  drifted.

## Verification

```
1685 tests passed
tsc --noEmit           clean
eslint .               clean
pnpm build             Compiled successfully
pnpm build:cli         1.02 MB
no file over 600 lines
```

New: 19 unit tests for rule evaluation and 5 runner integration tests, including
the Phase 2 exit criterion — **an invariant break is attributed to the step that
caused it**, with earlier steps still passing, inside one report.

## Not done

- **Contract cases are still absent from the portable manifest and the CLI.**
  The project format (Step 1e) is HTTP-only, so a contract suite cannot run in
  CI. This was flagged in the 2a summary and remains the largest gap; it blocks
  the "one report covering it" half of the exit criterion outside the browser.
- **The invariant form authors single-probe rules only.** `sum-equals` and
  probe-to-probe `equals` are fully supported by the engine, the schema, and the
  store, but composing them needs a richer editor than a one-line form.
- **No fork/virtual-network verification.** Execution was tested against stubs
  and typed fixtures, not a live fork. The exit criterion's "against a fork"
  clause is unproven.
- **Invariants are not part of generation.** A generated baseline proposes cases
  but never proposes an invariant.
- **The Invariants panel is hidden when a contract has no cases**, since the
  Tests tab early-returns to an empty state.
