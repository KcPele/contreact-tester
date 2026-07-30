# Step 3 — Hybrid Backend ↔ Chain Workflows

Date: 2026-07-29
Status: done (engine and execution); authoring UI deferred — see Not done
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

## Not done

- **No authoring UI for hybrid steps.** The engine executes contract and poll
  steps and the UI supplies the chain executor, but the workflow builder still
  only composes HTTP steps. A user cannot yet *create* a hybrid workflow from
  the app — this is the largest remaining gap in Phase 3 and should be the next
  piece of work.
- **The CLI does not run hybrid workflows.** `run-contracts.ts` runs contract
  suites and `run-project.ts` runs HTTP cases; neither drives a mixed workflow.
  The executor factory is CLI-ready, so this is wiring rather than design.
- **The exit criterion is proven by test, not by a live run.** The
  signature → write → event → reflection sequence has no end-to-end execution
  against a real chain and backend, because a write needs a funded wallet.
  Reads and simulations were exercised live in Step 2f.
- **Drag bindings are still live-only.** 3.2 is satisfied by extraction, but the
  `lib/bindings/` drag relationship is still not saveable as a step.
