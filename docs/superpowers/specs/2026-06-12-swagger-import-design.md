# Backends Workspace + Swagger/OpenAPI Import — Design

Date: 2026-06-12
Status: implemented (2026-07-21)

## Implementation record

The shipped implementation keeps the approved upload/preview/import workflow
and strengthens several areas found during implementation review:

- Re-imports carry source provenance and a baseline hash. Unedited imports are
  updated in place; edited or manually-created route matches are explicit
  conflicts and are never overwritten unless selected by the user.
- `EndpointConfig` now has optional structured path/query/header values,
  request content type, imported response documentation, and import metadata.
  These extras are packed into the existing endpoint `headers` JSON column
  under a validated reserved key, so no database migration is required and
  legacy endpoint rows remain readable.
- Imported path/query values are editable and materialized at Play time.
  Common OpenAPI query serialization styles are supported. Imported JSON
  response examples are shown as documentation alongside live responses.
- Parsing is bounded to 5 MB, 2,000 operations, 10,000 schema nodes, and a
  maximum schema depth. External references and unsupported request formats
  are reported as preview warnings.
- OpenAPI source identity uses an explicit `x-contract-tester-source-id` when
  supplied, otherwise the normalized title plus server list. This avoids
  same-title imports from unrelated hosts sharing provenance.

These implementation safeguards supersede the narrower data-model and
per-endpoint-header statements below while preserving the original product
intent.

## Context

The Backends page (`/backends`) is a standalone place to configure and test
any backend and its endpoints, independent of any contract. Backends are the
existing shared auth-store **profiles** and endpoints belong to a backend via
`endpoint.backendId`, so a backend tested here is the same one shown when you
open a contract's backend panel — no separate storage. This feature adds a
**Swagger / OpenAPI importer** to a backend: upload a spec JSON and have its
routes, request-body templates, query/path params, and base URL turned into
ready-to-Play endpoints.

## Decisions

- **Import flow**: upload → parse → **preview checklist** (grouped by tag) →
  user selects which endpoints to import.
- **Pull from spec**: base URL (from `servers[]` / `host`+`basePath`), request
  **body templates**, **query/path params**, and an **auth-scheme hint**.
- **Formats**: OpenAPI 3.x **and** Swagger 2.0, **JSON only**. No YAML, no new
  runtime dependency — a small local parser + same-document `$ref` resolver.
- **Re-import**: **merge by `method` + resolved `path`** — update the matching
  endpoint in place, only create genuinely new ones. No duplicates.

## Data model — no schema change

Imported endpoints are ordinary `EndpointConfig`s:
`{ id, name, method, url, body, backendId }`. The importer only calls the
existing `addEndpoint` / `updateEndpoint` actions and `updateProfile` for the
base URL. Everything therefore syncs to the team and mirrors in live sessions
for free.

## Architecture

### Parser — `lib/swagger/parse.ts` (pure, framework-free, unit-testable)

Input: parsed JSON (unknown). Output: a normalized, spec-version-agnostic
model:

```ts
type ParsedSpec = {
  title: string;
  baseUrls: string[];              // servers[].url, or host+basePath (2.0)
  auth: "bearer" | "apiKey" | "basic" | null;  // from securitySchemes/securityDefinitions
  operations: ParsedOperation[];
};
type ParsedOperation = {
  method: HttpMethod;              // upper-cased; non-standard verbs skipped
  path: string;                    // raw spec path, e.g. /users/{id}
  operationId?: string;
  summary: string;                 // summary || operationId || `${method} ${path}`
  tag: string;                     // first tag || "default"
  bodyTemplate: string;           // "" for GET/no-body; else pretty JSON
  query: { name: string; required: boolean }[];
  pathParams: string[];
};
```

- **Version detection**: `openapi` field → 3.x; `swagger: "2.0"` → 2.0.
  Anything else → friendly error.
- **`$ref` resolver**: resolves same-document refs — `#/components/schemas/*`
  (3.x) and `#/definitions/*` (2.0). Tracks a visited set so recursive schemas
  terminate (emit `null` / `{}` at the cycle).
- **Body template from schema**: walk the schema → example JSON.
  - `example`/`default` present → use it.
  - `enum` → first value.
  - by `type`: string→`""` (format date-time→ISO now, uuid→zeros), integer/
    number→`0`, boolean→`false`, array→`[<one element template>]`,
    object→recurse over `properties`.
  - Serialized with `losslessStringify` (the app's BigInt-safe pretty printer)
    so large integer examples don't corrupt.
- **Body source by version**: 3.x `requestBody.content["application/json"].
  schema`; 2.0 the `in: "body"` parameter's `schema`.
- **Params**: 3.x + 2.0 `parameters` with `in: "query"` → `query[]`;
  `in: "path"` → `pathParams[]`. Header/cookie params ignored (per-endpoint
  headers aren't in the client model; auth headers come from the profile).

### URL assembly — `lib/swagger/to-endpoint.ts`

Turns a selected `ParsedOperation` into `Omit<EndpointConfig,"id">`:

- `url`: the spec path with **path params kept literal** (`/users/{id}`) so the
  user swaps them in, plus query params appended as a template
  `?page=&limit=` when any exist. Stored as a `/path` (resolved against the
  backend base URL) unless the operation carried an absolute server.
- `name`: `summary` (truncated); collisions get no special handling — merge is
  by method+path, not name.
- `body`: `bodyTemplate`.
- `method`, `backendId`: from the operation and the target profile.

### Import orchestration — `lib/swagger/import.ts`

`importOperations(profileId, ops, { setBaseUrl })`:
- Builds a `method + normalizedPath` index of the profile's existing endpoints.
- For each selected op → `to-endpoint` → if index hit, `updateEndpoint(id, …)`;
  else `addEndpoint(…)`. Returns `{ created, updated }` counts.
- If `setBaseUrl` and the profile's `baseUrl` is empty (or user opted in),
  `updateProfile(profileId, { baseUrl })`.
- Auth hint: if `auth` is `basic` and the profile is untouched-default, suggest
  `credentials`; otherwise leave `authType` alone (never overwrite a
  configured flow). Surfaced as a preview note, applied only on user opt-in.

### UI — `components/backends/swagger-import-dialog.tsx`

Opened from an **"Import OpenAPI"** button next to "Add endpoint" in
`BackendDetail`.

1. **Drop zone / file picker** (`.json`) + a paste-JSON textarea fallback.
   Parse on load; parse/validation errors shown inline (bad JSON, unknown
   version, no operations).
2. **Preview**: spec title; detected base URL (a `Select` if several, with an
   "apply to backend" checkbox); auth hint line; endpoints grouped by tag with
   a checkbox each (method badge + path + summary), tag-level select-all, and a
   global select-all. New vs. "will update" tag per row (from the merge index).
3. **Footer**: "Import N endpoints" → calls `importOperations`, toasts
   `created`/`updated` counts, closes. Everything runs client-side; no new API
   route.

## Reusability & altitude

- The parser and mappers are **pure modules** with no React/store imports —
  each independently testable and holds in context on its own.
- The dialog only orchestrates existing store actions, so imported endpoints
  are indistinguishable from hand-added ones and inherit sync + live-mirror.
- One new file group under `lib/swagger/*` + one dialog; `BackendDetail` gains
  a single button. No change to the endpoint/contract data model.

## Edge cases

- **Huge specs**: preview list virtualization is out of scope; specs in the
  low hundreds render fine. Select-all + tag filter keep it usable.
- **Recursive schemas**: visited-set guard caps body-template depth.
- **`allOf`/`oneOf`/`anyOf`**: `allOf` merged (shallow); `oneOf`/`anyOf` use the
  first subschema. Noted, not perfect — templates are a starting point.
- **No `servers`**: base URL step shows "none found"; endpoints import as
  `/path` and rely on the backend's existing base URL.
- **Non-JSON request bodies** (form-data, etc.): body template left empty with
  a note; the route still imports.
- **Malformed spec**: parser throws typed errors caught by the dialog.

## Out of scope

Per-endpoint headers, YAML, external `$ref` (other files/URLs), response-schema
validation of live Play results, and auto-filling auth secrets.

## Build order

1. `lib/swagger/parse.ts` + `$ref` resolver + schema→template (unit tests:
   3.x sample, 2.0 sample, recursive schema, enum/example handling).
2. `lib/swagger/to-endpoint.ts` + `lib/swagger/import.ts` (merge-by-method+path;
   tests for create vs update and query/path assembly).
3. `swagger-import-dialog.tsx` + wire the "Import OpenAPI" button into
   `BackendDetail`.
4. Verify: import a real spec (e.g. the qrrent treasury spec), confirm
   endpoints appear, Play one, re-import and confirm updates (no dupes),
   `pnpm build` + `pnpm lint`.
