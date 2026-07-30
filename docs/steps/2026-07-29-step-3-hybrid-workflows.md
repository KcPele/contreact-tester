# Step 3 — Hybrid Backend ↔ Chain Workflows

Date: 2026-07-29
Status: done — engine, authoring UI, and headless execution
Plan: `../specs/2026-07-29-testing-platform-delivery-plan.md` (Phase 3)

## What it does

A workflow step can now be an HTTP call, a contract call, or a bounded poll.
All three share one variable scope and one report, so the backend↔chain seam is
testable end to end:

> ask the backend for a signature → submit it on chain → assert the emitted
> event → poll the backend until it reflects the on-chain state

| File | Responsibility |
|---|---|
| `lib/testing/workflow.ts` | step union, orchestration, shared variable scope |
| `lib/testing/workflow-steps.ts` | contract-step and poll-step execution |
| `lib/testing/contract-extraction.ts` | contract result → runtime variable |
| `lib/testing/contract-workflow-executor.ts` | chain bridge, shared by UI and CLI |
| `modules/backend-tests/hooks/use-workflow-contract-executor.ts` | UI wiring |

## 3.1 Unified steps

`WorkflowCase` became a discriminated union. `kind` is optional on HTTP steps,
so every existing caller compiles and behaves unchanged.

```ts
{ phase, testCase }                                        // HTTP (unchanged)
{ phase, kind: "contract", contractId, contractCase }       // chain
{ phase, kind: "poll", testCase, timeoutMs, intervalMs }    // bounded retry
```

## 3.2 Cross-domain extraction

Contract results feed the same `RuntimeVariable` scope HTTP extractions use, so
a value from a chain call templates into a later request with no special
handling. Three sources: `contract-return` (optionally by path),
`contract-event` (named argument, with occurrence), and `contract-receipt`
(status, gas, confirmations).

## 3.3 Eventual consistency

A poll step repeats a case until its assertions pass or its budget is spent,
recording the attempt count. Bounded and explicit rather than a sleep.

## Decisions that matter later

**The engine stays chain-agnostic.** `workflow.ts` takes an injected executor
rather than importing viem. That keeps every step kind testable without a chain,
and lets the browser (wallet sender) and the CLI (no sender) share one factory.

**The executor is passed in options, not input.** `runTestWorkflow` deep-freezes
its input through `immutableSnapshot`, which rejects functions by design. This
was found by a failing test, not by inspection.

**A contract step with no executor errors.** Silently skipping would let a
workflow report success while never touching the chain.

**A failed extraction fails its own step.** Otherwise a later step templating
the missing variable fails far from the real cause.

**Chain values are normalised before becoming variables**, so a 256-bit number
reaches a later request as an exact decimal string and no bigint can reach a
template, a report, or persisted state.

**Workflow runs never write to chain.** The UI wires the executor with
`allowWrites: false`: a contract write belongs to an explicit contract run with
its own opt-in, not to a backend suite that a user may run casually.

## Verification

12 new tests covering: HTTP and contract steps in one ordered run with one
report; an event-decoded value reaching a later HTTP step through the shared
scope; a missing executor erroring; a failed extraction failing its step;
stop-on-failure honouring a failed contract step; polling that succeeds first
try, that retries until the backend catches up, and that gives up at the
deadline; plus extraction normalisation, simulate-vs-write event handling,
path reads, and secret redaction.

Gate: 1844 tests, tsc clean, ESLint clean, `pnpm build` and `pnpm build:cli`
both succeed, no file over 600 lines.

## Authoring UI (added after the first pass)

The workflow editor composes all three step kinds:

- **Add contract step** beside **Add request**, disabled with an explanatory
  title when the workspace has no contract cases.
- A contract step picks from contract cases and shows what it will run
  (`transfer(address,uint256)` in simulate mode), warning that writes never run
  inside a workflow.
- Any HTTP step can become a poll with **Retry until it passes**, exposing the
  timeout and interval rather than hiding a sleep.
- Steps carry a badge so chain and poll steps are identifiable at a glance.

Three reference surfaces had to learn about contract cases, each of which would
otherwise have silently discarded a hybrid workflow:

1. `WorkflowReferenceCatalog` gained `contractTestCaseIds`; without it the
   reconciler pruned every contract step as a dangling reference.
2. The manifest's own strict step schema rejected the new fields.
3. The manifest's graph check resolved contract steps against the HTTP case set.

## Headless execution

```bash
pnpm dlx contract-tester-cli run testing/ --workflows
pnpm dlx contract-tester-cli run testing/ --workflow checkout-flow
```

`lib/cli/run-workflows.ts` drives the same engine with the same contract
executor factory. Writes are skipped with a reason, since no wallet exists.

### Verified live

A hybrid workflow run through the built binary against a local server **and**
BNB Smart Chain — an HTTP step, a contract read against the real CAKE contract,
and a poll step, in one ordered run and one report:

```
hybrid flow
  PASS  health is 200
  PASS  symbol reads
  PASS  health is 200
  3/3 passed                                   EXIT=0
```

With the contract assertion deliberately wrong, the failure is attributed to
that step and the run exits 1:

```
  PASS  health is 200
  FAIL  symbol reads
      symbol is Cake
        Expected NOTCAKE, received Cake
  PASS  health is 200
  2/3 passed · 1 failed                        EXIT=1
```

Gate: 1864 tests, tsc clean, ESLint clean, both builds, no file over 600 lines.

## Not done

- **The exit criterion's write half is unproven live.** The
  signature → write → event → reflection sequence needs a funded wallet, so only
  the read and poll halves have been executed against a real chain. The write
  path is covered by tests and by the Step 2 execution work.
- **Contract-step extractions have no editor.** They are authored in the stored
  definition, validated, and executed, but the step card does not yet expose the
  return/event/receipt picker the way HTTP extractions are exposed.
- **Drag bindings are still live-only.** 3.2 is satisfied by extraction, but the
  `lib/bindings/` drag relationship is still not saveable as a step.
