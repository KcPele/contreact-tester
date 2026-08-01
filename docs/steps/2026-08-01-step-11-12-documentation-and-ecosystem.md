# Steps 11 and 12 — Documentation and ecosystem

Date: 2026-08-01
Status: done — Phase 11 complete; Phase 12 delivered selectively, with the
deferrals named
Plan: `../specs/2026-07-29-testing-platform-delivery-plan.md` (Phases 11–12)
and `../specs/2026-07-29-product-documentation-plan.md`

## Phase 11 — Documentation

The documentation plan's own principle was that a phase is not done until its
docs page exists, and that held: Phases 6 through 10 each shipped their detail
page with the feature. What was still missing was Section 4 — the cross-cutting
reference pages nobody reads end to end but everybody looks things up in.

| Page | Answers |
|---|---|
| `first-steps` | A first API test and a first contract test, end to end |
| `glossary` | What each overloaded term means here |
| `limits-and-errors` | Every cap, exit code, and failure reason |
| `security-and-privacy` | What is stored, redacted, transmitted, never collected |

### A schema change the content needed

`DocDetailSection` gained a `table` block. The reference pages are genuinely
tabular — a limit, its value, and why — and forcing that into definition cards
made them unscannable, which defeats the point of a reference. Tables scroll
inside their own container so a wide one never makes the page scroll sideways
on a phone.

### The glossary exists because two words collide

"Contract" means a deployed on-chain program *and* the agreement between an API
and its callers — Phases 2–3 built one, Phase 8 built the other, and they share
nothing but the word. "Environment" means three things: a named variable set, a
deployment target, and a process variable. Each entry fixes one meaning, and
where useful says what the term is *not*.

### The coverage test changed shape

`content.test.ts` asserted a 1:1 mapping between overview sections and detail
pages. A reference *area* carries several details under one section, so the
assertion is now two-way instead: every `detailSlug` must resolve, and every
detail must belong to a real section. An orphaned page still fails the build;
a second page under one section no longer does.

## Phase 12 — Ecosystem, selectively

The plan marks this phase **demand-driven**, and treating that as licence to
build all of it speculatively would have been the wrong reading. Three items
were tractable, valuable, and honest to build now. The rest are named below
with the reason.

### Trace correlation

Every request now carries a W3C `traceparent`, and the id appears in the run
report. A failing assertion links to the span the backend recorded rather than
being correlated by guessing from timestamps.

**No OpenTelemetry SDK.** The header is a documented 55-character format;
emitting one needs no dependency, no exporter, and no collector, and anything
that reads W3C trace context picks it up. Adding the SDK would have bought a
vendor decision nobody asked for.

One trace per request, not per run: a suite is not a distributed transaction,
and grouping fifty unrelated calls under one id makes each of them harder to
find. When the server echoes the header back, its id wins — that is the one it
recorded against.

### GraphQL

GraphQL is HTTP underneath — one endpoint, a POST, a JSON body with `query` and
`variables` — which is exactly why it fits and why WebSocket and gRPC do not.
Once each root field is presented as an operation, everything already built
works on it unchanged: assertions, mutations, workflows, the drift diff, the
mock, the spec lint.

Two decisions carry the weight:

- **A generated operation includes a selection set.** GraphQL rejects a query
  that selects nothing from an object type, so an operation without one does
  not merely test little — it does not run. Scalar leaves, one level deep;
  guessing at nested selections produces queries that are large, slow, and
  usually wrong.
- **The imported response documents an `errors` array.** GraphQL answers 200
  even when the operation failed, so a status assertion alone proves nothing,
  and the schema says so where somebody writing an assertion will see it.

### Multi-chain breadth

Eleven chains, each with an explorer so a transaction hash in a report is a link
rather than a hex string. Mainnet chains are flagged, and `isMainnetChain`
treats an **unknown** chain as mainnet — assuming a chain nobody classified is a
testnet is how a real transaction gets sent by accident.

## Deliberately not built

Named rather than silently skipped:

- **WebSocket and SSE execution.** Both need a streaming transport, a different
  run model (a stream has no single response to assert on), and a different
  evidence shape. That is a phase, not a feature, and nobody has asked.
- **gRPC execution.** Needs `@grpc/grpc-js`, reflection or compiled stubs, and
  HTTP/2. The contracts are already imported and diffable; execution is the
  expensive half and would be speculative.
- **SSO and SCIM.** Enterprise identity is demand-driven by definition — the
  shape depends entirely on which IdP a customer runs. Building it against an
  imagined one produces an integration nobody can use.
- **Data residency and quotas.** Both are deployment concerns that need a real
  operator with a real constraint. There is no honest default to pick.

## Verification

**Gate:** 1353 tests across 139 files, `tsc` clean, ESLint clean, `pnpm build`
and `pnpm build:cli` succeed.

**A parser bug the tests caught.** The GraphQL type-block pattern required a
newline before the closing brace, so every single-line declaration —
`type Query { ping: String! }` — was silently skipped and the schema looked
empty. Body matching now allows one level of nesting too, so an input default
such as `filter: Filter = {live: true}` does not swallow the rest of the block.

## Not done

- **No live GraphQL run.** The parser, the generated documents, and the spec
  presentation are tested against a real schema, but nothing has been executed
  against a running GraphQL server.
- **Trace links are template-only.** `traceLink` builds a URL from a template,
  and the report shows a copyable id — but there is no settings field to store
  the template, so nothing is clickable yet.
- **Wave A of the documentation plan is still partial.** The per-assertion-
  family reference pages it calls for do not exist; assertions are documented
  as one page rather than one page per family.
- **The doc plan's cross-links are not automated.** The glossary is not linked
  from the terms it defines; readers find it through the Reference section.
