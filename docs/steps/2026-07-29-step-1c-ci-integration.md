# Step 1c — CI Integration

Date: 2026-07-29
Status: done
Plan: `../specs/2026-07-29-testing-platform-delivery-plan.md` (Phase 1.2, 1.3)

## What it does

Makes the headless runner usable as a merge gate: SARIF findings, inline pull
request annotations, and a workflow implementing the three-stage shift-left model.

## SARIF output

`--reporter sarif` writes `contract-tester.sarif` (SARIF 2.1.0). GitHub renders
it natively in code scanning, so a contract failure appears as a finding rather
than a line in a job log. Only non-passing cases become results; failures and
errors are `error`, skips are `note`. Every finding is anchored to the manifest
that produced it, path-normalised to repo-relative so it is clickable.

## Pull request annotations

When the runner sets `GITHUB_ACTIONS=true`, the CLI emits workflow commands:

```
::error file=testing/project.json,title=missing route::Expected status 200, received 500
::notice title=contract-tester::1/2 passed · 1 failed · 0 errored · 0 skipped
```

Messages are escaped (`%0A`, `%3A`, `%2C`, `%25`) so an assertion message
containing newlines or delimiters cannot break out of the command — pinned by
test. Local output is unaffected.

## The workflow

`.github/workflows/api-tests.yml` implements two of the three stages:

| Stage | Trigger | Target |
|---|---|---|
| Pull request | `pull_request` | **mock server** — no shared environment, so a merge decision never depends on staging being up |
| Pre-deploy | `push` to main, or manual | real deployed environment, credentials from GitHub secrets |

Pre-commit (spec lint + changed-endpoint tests) is intentionally left to a local
hook and lands with the spec-lint work in Phase 6.6.

The PR job needs `security-events: write` to upload SARIF. It starts the mock,
polls until it answers, then runs with `CT_BASE_URL_CORE` pointed at loopback —
no real base URL or credential involved.

## Files

| Path | Responsibility |
|---|---|
| `lib/cli/sarif.ts` | run → SARIF 2.1.0 |
| `lib/cli/annotations.ts` | GitHub workflow commands, escaping, summary |
| `.github/workflows/api-tests.yml` | staged pipeline |

## Verification

Confirmed end to end against a live server with `GITHUB_ACTIONS=true`: correct
`::error` and `::notice` commands emitted, valid SARIF written with one result
for the single failing case and none for the passing one.

Gate after 1a + 1b + 1c: **647 tests**, `tsc` clean, ESLint clean, `pnpm build`
and `pnpm build:cli` both succeed, no file over 600 lines.

## Not done

- The workflow references `testing/project.json`, which does not exist yet — it
  arrives with Step 1e (on-disk project format). Until then the workflow is a
  template, not a running pipeline.
- Pre-commit stage deferred to Phase 6.6.
- Sharding, affected-path selection, and the control API are Step 1d.
