# Step 2a — Contract Test Case Model and Comparison Primitives

Date: 2026-07-29
Status: done
Plan: `../specs/2026-07-29-testing-platform-delivery-plan.md` (Phase 2.1)

## What it does

Introduces the ABI-driven contract test case: a function signature, its exact
inputs, an execution mode, a caller identity, and assertions — stored per
contract and sharing the run/report model with HTTP tests (Phase 2.3 wires the
runner into the same `ApiTestRun` surface; nothing here invents a parallel
one).

From any function card, **Save as test** captures the current validated inputs
into a case. The contract page gains a **Tests** tab listing its cases with
enable/disable, duplicate, and delete. Cases persist in the browser
(`ct-contract-tests`) and are validated with zod on every store write.

```ts
type ContractTestCase = {
  contractId: string;
  functionSignature: string;   // canonical, e.g. "transfer(address,uint256)"
  inputs: Record<string, string>;       // leaf-path → raw input string
  arrayCounts: Record<string, number>;  // dynamic-array path → row count
  mode: "read" | "simulate" | "write";
  caller: { kind: "anonymous" | "connected-wallet" } | { kind: "impersonated"; address };
  value?: string;        // decimal native amount, payable only
  gasLimit?: string;     // decimal gas units; absent = node estimate
  blockTag: "latest" | { blockNumber: string };
  assertions: ContractAssertion[];      // 27 kinds typed; evaluators land in 2b
  // + id, name, description, enabled, source, timestamps
};
```

The comparison primitives — built first, per the plan — are the day-one defence
against false failures:

- **BigInt-safe** — decimals compare as sign/digits/scale parts at arbitrary
  precision; a uint256 max never passes through `Number`.
- **Decimal-aware** — when either side is a decoded numeric (bigint/number),
  both compare as exact decimals: `"1.0"` matches `1n`.
- **Checksum-insensitive** — address-shaped strings compare case-insensitively;
  other strings (including bytes) compare exactly.

## Files

| Path | Responsibility |
|---|---|
| `lib/testing/contract-values.ts` | decimal parser/comparator, address and structural equality, evidence normalization |
| `lib/testing/contract-types.ts` | `ContractTestCase`, `ContractTestSuite`, `ContractAssertion` (27 kinds) |
| `lib/testing/contract-schema.ts` | zod validation for the whole model |
| `lib/stores/contract-tests-store.ts` | persisted cases + suites; validated adds return `{ ok, id } \| { ok, error }` |
| `modules/contract/utils/case-draft.ts` | pure capture of form state → `inputs` + `arrayCounts` |
| `modules/contract/hooks/use-save-as-test.ts` | builds the draft case (safe defaults) |
| `modules/contract/save-as-test-button.tsx` | name + mode dialog on every function card |
| `modules/contract/tests-section.tsx` + `hooks/use-contract-tests.ts` | the Tests tab |
| `modules/docs/details/contract-testing.ts` | `/docs/contract-testing` |

## Decisions that matter later

**The case stores raw input strings, not coerced values.** `inputs` is exactly
what the ABI form holds, and replay reuses `modules/contract/utils/coerce.ts`
with readers over the stored records — the plan's mandated reuse point. This
keeps drag-binding-era string handling identical between interactive and test
execution, and keeps cases serializable (no bigints in storage).

**Write-mode cases default to `simulate`.** The save dialog only offers
simulate/write for state-changing functions, defaulting to simulate; `write` is
labelled as requiring per-run opt-in. The enforcement of that opt-in is an
execution concern and lands in Step 2c — the model already carries the intent.

**Caller defaults are conservative.** Reads save as `anonymous`; simulate/write
as `connected-wallet`. `impersonated` exists in the model (needed for
access-control probes in Step 2d) but has no authoring UI yet.

**The assertion union is fully typed now, evaluated next.** All 27 kinds across
the seven families (return value, revert, events, state delta, gas, receipt,
ABI shape) have config types and zod schemas, so the stored model is stable
before the evaluators arrive. A test pins one minimal valid config per kind;
adding a kind without a schema entry stops type-checking.

**Two assertions from the plan table are deferred, not dropped.** Gas
regression vs. a stored baseline needs the baseline store (Phase 4.5); ordered
event sequences across *multiple* receipts need workflows (Phase 3). The
`event-sequence` kind here is an ordered subsequence within one receipt.

## Verification

- Unit: 82 new tests — decimal parsing/ordering beyond 2^53, address equality,
  structural equality, schema acceptance/rejection per kind, store CRUD and
  suite membership, draft capture (nested dynamic arrays, tuples, fixed
  arrays).
- Live UI (dev server, Playwright): seeded a contract, saved a read case
  (verified the stored record field-by-field), saved a write case with a
  two-row dynamic array (verified `arrayCounts: { "0": 2, "1": 1 }` and
  `caller: connected-wallet`), confirmed the Tests tab after a full page
  reload, and toggled a case off with the change persisted. The `name()`
  auto-read resolved to "Wrapped BNB" against the live BSC RPC during the same
  session, confirming the page's chain stack was really up.
- Docs: `/docs/contract-testing` renders all four sections; the `/docs` index
  links it; `content.test.ts` still passes (every detail slug resolves).
- Gate: **1470 tests**, `tsc --noEmit` clean, `eslint .` exit 0, `pnpm build`
  succeeds, no file over 600 lines.

## Not done

- **Cases cannot run yet.** Execution (read/simulate/write with the opt-in
  gate, per-environment RPC) is Step 2c; assertion evaluators are Step 2b. The
  Tests tab is deliberately a management surface only — no disabled run button
  pretending otherwise.
- **No assertion editing UI.** Cases save with `assertions: []`; the editor
  arrives with the evaluators in 2b.
- **`ContractTestSuite` has store support but no UI** — it exists for invariant
  sequencing (Step 2e) and hybrid workflows (Phase 3).
- **No CLI/manifest support for contract cases.** The portable project format
  (Step 1e) is HTTP-only; contract cases must join it before the Phase 2 exit
  criterion ("one report covering it") can hold in CI. Noted for the Step 2
  close-out.
- **Impersonated-caller authoring** and pinned-block authoring are model-only.
