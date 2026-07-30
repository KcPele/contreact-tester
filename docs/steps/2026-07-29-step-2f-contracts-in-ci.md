# Step 2f — Contract Tests in the Portable Project and CI

Date: 2026-07-29
Status: done
Plan: `../specs/2026-07-29-testing-platform-delivery-plan.md` (Phase 2 close-out)

## Why

The Phase 2 exit criterion asks for "one report covering it". That held in the
browser but not headlessly: the portable project format was HTTP-only, so a
contract suite could not run in CI. Flagged in the 2a and 2b–2e summaries.

## What changed

A project now carries three optional collections alongside the HTTP ones:
`contracts`, `contractTestCases`, and `contractSuites` (which hold invariants).

```
testing/
  contracts/<id>.json
  contract-tests/<id>.json
  contract-suites/<id>.json
```

```bash
export CT_RPC_URL_CONTRACT_RPC_URL=https://your-node.example.com
pnpm dlx contract-tester-cli run testing/
```

| File | Responsibility |
|---|---|
| `lib/cli/run-contracts.ts` | plan and execute contract runs headlessly |
| `lib/testing/project-manifest/*` | types, schema, digest, export, import |
| `lib/cli/project-directory.ts` | contract directories in the committed form |
| `lib/cli/main.ts` | contract-first planning; shared multi-run reporting |
| `modules/testing/project-manifest-adapter.ts` | export selection from the stores |

## Decisions that matter later

**The RPC endpoint never travels.** Contracts store an opaque `rpcReference`
resolved from `CT_RPC_URL_<REFERENCE>`, exactly as a backend's base URL is. RPC
URLs routinely carry an API key, so a committed project must not hold one.
Address, chain and ABI do travel — they are public on-chain facts.

**Writes are structurally impossible headlessly.** `allowWrites` is never set,
so a write case skips with the runner's stated reason rather than failing or
appearing to pass. Signing needs a wallet the CLI does not have.

**Only tested contracts are exported.** Carrying an untested contract would put
an address and ABI in a committed file for no benefit.

**Optional collections are omitted when empty**, in the manifest, the digest,
the directory form, and the import preview. A project exported before contract
testing keeps its original digest byte for byte.

**A project with only contract tests needs no backend base URL.** Contract runs
are planned before the HTTP configuration check, so a contract-only project does
not fail on a missing `CT_BASE_URL_*`.

## Two defects found and fixed

**Three copies of the digest field list had drifted.** `manifestContent`,
`validateTestingProjectManifest`, and `applyTestingProjectImport` each restated
which collections are digested. Adding a collection to one broke the other two.
Import now calls the shared `manifestContent` helper; validation mirrors it
explicitly with a comment saying so.

**Contract runs crashed every file reporter.** Invariant results carried raw
`bigint` values, and `JSON.stringify` throws on those — so `--reporter json`,
`html`, and `junit` all died on any contract run. Found by running the real
binary, not by any test. Invariant evidence now passes through the same
`normalizeChainValue` + `jsonSafeEvidence` path as ordinary contract assertions.

## Verification

Live run against BNB Smart Chain, through the built binary, using the real CAKE
token contract:

```
$ node packages/cli/dist/contract-tester.mjs unpack contract-project.json ctesting
Unpacked 4 files
  ctesting/contracts/c-1.json
  ctesting/contract-tests/ct-1.json
  ctesting/contract-suites/cs-1.json

$ CT_RPC_URL_CONTRACT_RPC_URL=… run ctesting --reporter cli,json,junit
CAKE contract tests
  PASS  symbol is CAKE
  1/1 passed · 0 failed · 0 errored · 0 skipped
EXIT=0

JSON report:
  symbol is CAKE -> passed
    return-equals        | symbol is CAKE                     | pass
    contract-invariant   | Invariant: supply never decreases  | pass
```

A wrong expectation exits 1. Gate: 1825 tests, tsc, eslint, both builds, no file
over 600 lines.

## Not done

- **Contract runs are not narrowed by `--changed` or `--shard`.** Both apply to
  HTTP cases only; a contract project always runs in full.
- **A project with both HTTP and contract cases runs only the HTTP ones.** The
  contract path activates when there are no enabled HTTP cases. Mixed projects
  need a run-both mode, which belongs with the Phase 3 hybrid work.
- **Fork/virtual-network targeting is unverified.** The RPC override is passed
  through and was exercised against a public node, not a fork.
