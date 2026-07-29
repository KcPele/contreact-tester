# Steps 1d + 1e — Project Format, Selection, and Control API

Date: 2026-07-29
Status: done — **Step 1 complete**
Plan: `../specs/2026-07-29-testing-platform-delivery-plan.md` (Phase 1.4, 1.5, 1.6)

## 1e — Canonical on-disk project format

A single manifest is one huge JSON blob: a one-line assertion change shows as a
whole-file diff, and two people editing different endpoints conflict. The
committed form explodes it into one file per entity.

```
testing/
  project.json          metadata + digest only
  endpoints/<id>.json
  tests/<id>.json
  suites/<id>.json
  workflows/<id>.json
  environments/<id>.json
  data-tables/<id>.json
```

```bash
contract-tester unpack project.json testing/    # manifest → directory
contract-tester pack testing/ project.json      # directory → manifest
contract-tester run testing/                    # either form works
contract-tester mock testing/
```

`run` and `mock` accept a file or a directory, so CI takes one argument either
way.

**Digest handling.** A directory's digest is recomputed from its files before
validation, because the committed digest covers content that now lives across
many files. Hand edits are therefore accepted — but validation still runs, so a
hand-edited directory that introduces unsafe or value-bearing schema evidence is
still rejected. Both behaviours are pinned by test.

Writes are canonical and idempotent: re-exporting an unchanged project produces
byte-identical files, and entities deleted in the app have their files removed
rather than left behind.

## 1d — Selection: sharding and affected paths

```bash
contract-tester run testing/ --shard 2/3
contract-tester run testing/ --changed testing/endpoints/e-users.json,testing/tests/t-3.json
```

**Sharding** stripes round-robin rather than slicing contiguous blocks: adjacent
cases in a manifest tend to hit the same endpoint and cost the same, so striping
balances better. Shards are proven disjoint and lossless, and preserve relative
order — a shard behaves exactly like the full run with cases removed, never
reordered.

**Affected-path selection** maps a changed endpoint file to every case targeting
that endpoint, and a changed test file to that case. Anything it cannot map
(`project.json`, environments, suites, unrelated files) **fails open and runs
the full selection** — the only defensible default for a merge gate.

The workflow wires this up: on a pull request it diffs against the base ref and
passes the changed project files through, so a one-endpoint change runs a
handful of cases instead of the suite.

## Control API

`POST /api/testing/runs` triggers a run over HTTP so a pipeline can integrate
without installing the binary.

- Authenticated; strict request schema, so a caller supplying `baseUrl` or any
  unknown field gets 400 rather than having it silently ignored.
- **Target base URL and secrets come from the server's environment only.** The
  caller supplies the project, never credentials. Pinned by test.
- Missing configuration returns 503 with the *names* of missing variables, never
  their values.
- Reuses the same selection, executor, and engine as the CLI, so an HTTP-triggered
  run cannot diverge from a CLI one.

**Limitation, deliberate:** runs are synchronous and bounded. There is no job
store or queue, so the caller waits for the result. Scheduled, queued, and
long-running executions arrive with the Phase 9 operations work.

## Files

| Path | Responsibility |
|---|---|
| `lib/cli/project-directory.ts` | directory read/write, canonical output, digest recompute |
| `lib/cli/load-project.ts` | accepts either project form, one validation path |
| `lib/cli/pack-command.ts` | `pack` / `unpack` |
| `lib/cli/selection.ts` | shard parsing/striping, affected-path narrowing |
| `lib/testing/control-run.ts` | server-side execution shared with the CLI |
| `app/api/testing/runs/route.ts` | control API transport |

## Verification

End to end as real commands: unpack produced 6 files, run from the directory
matched run from the manifest, shards 1/2 and 2/2 summed to the full set,
`--changed` narrowed to 1 case, an unmappable change failed open, and pack
round-tripped.

Gate for all of Step 1: **676 tests**, `tsc` clean, ESLint clean, `pnpm build`
and `pnpm build:cli` both succeed, no file over 600 lines.

## Step 1 status

Complete: 1a headless CLI · 1b mock server · 1c CI integration · 1d selection ·
1e on-disk format + control API.

Still open before end users can adopt it:

1. **No publish.** `dist/` is gitignored; `bin` points into it. Either publish to
   npm or add a `prepare` script.
2. **The UI export → CLI path is still unverified.** All testing used manifests
   built in code. Exporting a real project from the app and running it is the
   remaining confidence gap.
3. **`--env` does not yet activate environment variable substitution**, so
   projects using `{{env.*}}` templates will not resolve. Belongs with the
   environments work.
4. `testing/` does not exist in this repo, so the workflow is a correct template
   rather than a running pipeline until a project is committed.
