# Step 1b — Mock Server from the Project Manifest

Date: 2026-07-29
Status: done
Plan: `../specs/2026-07-29-testing-platform-delivery-plan.md` (Phase 1.3 dependency)

## What it does

Serves documented endpoints from a portable project so the pull-request gate can
run without a shared environment.

```bash
contract-tester mock project.json --port 4010
```

Behaviour:

- Matches templated paths, preferring the more literal route
  (`/users/me` beats `/users/{id}`).
- Returns the documented response, preferring a 2xx when several exist.
- `?__status=404` selects a specific documented status; an **undocumented**
  status returns 409 rather than being invented.
- 405 with an accurate `Allow` header when the path exists but the method does not.
- 404 for an undocumented path; 204 for a documented endpoint with no documented
  response.
- Binds to loopback only.

## Files

| Path | Responsibility |
|---|---|
| `lib/mock/schema-example.ts` | JSON Schema → one deterministic representative value |
| `lib/mock/route-matcher.ts` | method + path-template matching, specificity ordering |
| `lib/mock/mock-handler.ts` | pure request → response mapping |
| `lib/mock/server.ts` | thin `node:http` shell |

`schema-example.ts` is deliberately separate from
`lib/testing/generation/schema-values.ts`: that module enumerates boundary and
invalid candidates for test generation, whereas a mock needs exactly one
plausible value, identical on every run. It reuses the same seeding helpers so
mock output is reproducible.

## The constraint that shapes this

**The portable manifest strips value-bearing schema evidence** — `example`,
`default`, `enum`, and `const` are rejected by manifest validation, because the
format's secret boundary excludes anything carrying values.

Consequence: manifest-driven mocks return **type-correct synthesized values, not
documented examples**. For the PR gate this is arguably better — matching a
documented example would give false confidence that the shape is right. But it
means the mock cannot be used as a realistic fixture server for frontend
development without sourcing schemas from somewhere other than the manifest
(the live endpoint store or a raw OpenAPI document both retain examples).

## Verification

Unit-tested pure handler (routing, status selection, 405/404/204, reproducibility)
plus an integration test that boots the real server over HTTP through the CLI and
shuts it down cleanly. Confirmed as a live process: 204/404/405 all correct.
