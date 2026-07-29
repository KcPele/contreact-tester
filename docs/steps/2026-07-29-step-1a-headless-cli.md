# Step 1a — Headless CLI Runner

Date: 2026-07-29
Status: done
Plan: `../specs/2026-07-29-testing-platform-delivery-plan.md` (Phase 1.1)

## What it does

Runs a portable testing project from the command line, through the same engine
the browser uses, and exits non-zero on failure so CI can gate on it.

```bash
pnpm build:cli
export CT_BASE_URL_<REF>=https://api.example.com
node dist/contract-tester.mjs run project.json --reporter cli,junit --out ./test-results
```

Exit codes: `0` all passed · `1` a case failed or errored · `2` could not start
(bad arguments, manifest, or missing configuration).

Options: `--suite <id>` · `--env <name>` · `--reporter cli,json,junit,html` ·
`--out <dir>` · `--timeout <ms>` · `--no-stop-on-failure`.

## Files

| Path | Responsibility |
|---|---|
| `bin/contract-tester.ts` | executable entry |
| `lib/cli/args.ts` | argument parsing, zod-validated |
| `lib/cli/runtime-config.ts` | base URL + secrets from environment only |
| `lib/cli/portable-endpoint.ts` | manifest endpoint → runtime `EndpointConfig` |
| `lib/cli/node-request-executor.ts` | direct `fetch`, no proxy |
| `lib/cli/run-project.ts` | case selection and batch execution |
| `lib/cli/reporters.ts` | output formats and exit code |
| `lib/cli/main.ts` | orchestration; returns a code, never calls `process.exit` |
| `tsup.config.ts` | bundles to `dist/contract-tester.mjs` |

## Two decisions that matter later

**The UI's `prepareEndpointExecution` is browser-only** — it reads Zustand
stores for auth state and drag bindings. The CLI drops to the pure layer
beneath it, `materializeEndpointRequest`, with an explicit `PlaceholderContext`.
Consequence: **drag bindings do not apply in CI.** That is correct (they are a
live-interaction feature) but it is the one place UI/CLI parity is not literal.

**Configuration comes only from environment variables.** The manifest stores an
opaque `baseUrlReference` and pathname-only endpoints, so a committed project
can never carry a host or credential. Mapping is
`my-api` → `CT_BASE_URL_MY_API`, secret alias `admin-token` →
`CT_SECRET_ADMIN_TOKEN`. Missing configuration exits 2 *before any request is
sent*.

## Verification

Against a live local HTTP server, not only mocks: mixed pass/fail run exited 1
with correct per-assertion output, suite-scoped run exited 0, missing base URL
exited 2, and real JUnit XML was written.

A parity test pins the core claim: given identical responses, the headless path
and a direct engine invocation produce the same statuses in the same order and
the same pass/fail counts.

Gate: 614 tests (30 new), `tsc --noEmit` clean, ESLint clean, `pnpm build` and
`pnpm build:cli` both succeed. Added `tsup` devDependency; `/dist` ignored by
git and ESLint.

## Not usable by end users yet

1. `dist/` is gitignored and `bin` points into it — a fresh clone has no binary
   until `pnpm build:cli` runs. No npm publish yet.
2. Manifests must be hand-exported from the UI, and the **UI export → CLI path
   is unverified** — testing used manifests constructed in code.
3. `--env` scopes which secrets are required but does **not** yet activate
   environment variable substitution, so projects using `{{env.*}}` templates
   will not resolve correctly.
4. Data-driven iterations are not wired into the headless path.

Items 2–4 land with Step 1c (CI integration) and Step 1e (on-disk project
format). Item 1 needs a publish decision.
