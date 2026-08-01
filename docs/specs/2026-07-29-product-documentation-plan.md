# Product Documentation Plan — Expanding the `/docs` Route

Date: 2026-07-29
Status: delivered 2026-08-01 — see the note at the end
Parent: `2026-07-29-testing-platform-delivery-plan.md` (Phase 11)

Goal: every tool and every section of the product is documented in-app, so a
user can answer "what is this and how do I use it" without leaving the app or
reading source.

---

## 1. What exists today

The `/docs` route is already a real system, not a placeholder:

```
app/docs/page.tsx              overview index
app/docs/[slug]/page.tsx       detail pages
modules/docs/content.ts        DOC_SECTIONS — overview model
modules/docs/detail-content.ts detail registry
modules/docs/detail-types.ts   DocDetail / DocDetailSection / DocDefinitionItem
modules/docs/details/          ai-and-portability · assertions · automated-testing
                               backend-configuration · contracts
```

The content model is well-shaped — typed sections with paragraphs, definition
items (`term`/`text`/`config`/`example`), steps, code, and notes, with overview
sections linking to details via `detailSlug`.

**The problem is coverage, not architecture.** Five detail pages cover a product
that now has HTTP endpoints, auth chains, OpenAPI import, an assertion engine
with ~17 families, deterministic generation, mutations, suites, workflows,
environments, data tables, secrets, runs, analytics, exports, replay, project
transfer, AI drafts, and contract interaction. Most of that is undocumented.

---

## 2. Principles

1. **Documentation is written with the feature, not after it.** A phase in the
   delivery plan is not done until its docs page exists. This is why Phase 11
   is a formalisation, not a deferral.
2. **Document the tool, then the job.** Each page says what the thing is, then
   walks a real task end to end.
3. **Every configurable option appears somewhere.** If a control exists in the
   UI, it has a documented meaning, default, and bounds.
4. **Show the artifact.** Real assertion JSON, real report output, real manifest
   excerpts — not prose descriptions of them.
5. **Say what is not supported.** Explicit limits prevent misuse and support
   load. The AI model constraints are the current best example.
6. **No secrets, real endpoints, or real addresses in examples.** Placeholders
   only, matching the redaction rules the product enforces on itself.

---

## 3. Target information architecture

Reorganise from five flat details into six documented areas mirroring the app's
navigation. Overview sections stay as the index; details carry the depth.

### 3.1 Getting started
- Concepts and vocabulary: project, backend, contract, endpoint, test case,
  assertion, suite, workflow, run, report, draft.
- First backend test in five minutes.
- First contract test in five minutes.
- Where data lives, what persists, what leaves the machine.

### 3.2 Backends and endpoints
- Backend profiles, base URLs, environments.
- Authentication chains: bearer, basic, apiKey, OAuth2, mTLS *(Phase 9.5)*.
- Endpoint authoring, parameters, bodies, headers.
- OpenAPI/Swagger import: what evidence is retained, recursion and size limits,
  unsafe-key handling, what is deliberately dropped.
- Spec quality and linting *(Phase 6.6)*.

### 3.3 Tests and assertions
- Test case anatomy and lifecycle; enable/disable versus delete.
- **One reference page per assertion family** — status, headers, cookies, body
  path, values, collections, temporal, schema, latency, payload budget — each
  with config shape, example, and failure message.
- Assertion templates: what each professional policy pattern asserts.
- Deterministic generation: categories, seeds, idempotence, caps, skip reasons.
- Request mutations: what is safe, what fails closed, why mutation cases arrive
  disabled.
- Invariants *(Phase 2.5)*.

### 3.4 Suites, workflows, and data
- Suites, ordering, stop-on-failure.
- Workflows: setup/test/teardown, conditions, extraction chaining, retries,
  cancellation, safe teardown.
- Environments, variables, and the `env`/`data`/`secret` template syntax.
- Data tables and CSV import/export.
- Hybrid backend ↔ contract workflows *(Phase 3)*.

### 3.5 Running and reporting
- Run scopes: one case, one endpoint, a suite, a whole backend.
- Progress, cancellation, timeouts, retry behaviour.
- Reading a report: evidence, expected-vs-actual, redaction boundaries.
- Exports: JSON, JUnit, HTML, cURL replay.
- Analytics: trends, p50/p95, flake confidence, coverage taxonomy
  *(Phase 4.6)*.
- Baselines, retention, and quarantine *(Phase 4)*.
- CLI and CI usage *(Phase 1)* — the page that makes headless adoption possible.

### 3.6 Contracts
- Adding a contract: ABI, address, chain.
- Read, write, simulate, gas estimate, calldata.
- **ABI-driven testing** *(Phase 2)*: contract test cases, the assertion
  families, caller identity, fork and virtual-network targets.
- Safety model: simulate-before-send, mainnet write approval.
- Bindings between backend responses and contract inputs.
- What this product does **not** do: no Solidity source, no compiler, no
  coverage instrumentation, no symbolic execution — and which tools to use for
  those instead.

### 3.7 AI assistance
- What the AI does and does not decide. Drafts are drafts; assertions decide.
- Review, approval, and provenance.
- Redaction: exactly what is sent to the model.
- **Server-owned run policy**: why there are no user-facing limits, and where an
  operator changes them.
- **Model requirements**: strict structured outputs required; no free OpenRouter
  endpoint satisfies zero-data-retention; `temperature` excludes the GPT-5
  family under `require_parameters`; Anthropic endpoints fail the `zdr` filter.
  Configured via server-only `AI_DEFAULT_MODEL`.
- Failure codes and what each means.
- Cost model.

### 3.8 Project transfer and portability
- What the manifest contains and what it deliberately excludes.
- Export, dry run, skip/replace/rename, confirmed import.
- Digests, collision protection, and the secret boundary.
- Git-committed project layout *(Phase 1.6)*.

---

## 4. Cross-cutting reference pages

- **Glossary** — one definition per domain term, linked from everywhere.
- **Assertion reference index** — every family in one scannable table.
- **Error and status reference** — every failure code the product can emit
  (deterministic, AI, and transport) with cause and remedy.
- **Limits and defaults** — every cap in one table: case counts, token budgets,
  payload sizes, timeouts, retention.
- **Security and privacy model** — what is stored, redacted, transmitted, and
  excluded; the single page to hand a security reviewer.

---

## 5. Delivery approach

**Do not write all of this at once.** It would document a product that is about
to change substantially in Phases 1–8.

| Wave | Scope | Timing |
|---|---|---|
| A | Backfill what exists today: assertions, generation, suites/workflows, environments/data, running/reporting, AI, transfer, contracts-as-they-are | before Phase 2 lands |
| B | Getting-started paths + glossary + limits and error references | with Phase 5 (navigation) |
| C | New-feature docs written per phase as a completion requirement | continuous |
| D | Security/privacy model page | with Phase 9.6 (RBAC/audit) |

Wave A is the honesty debt: the product currently does far more than it explains.

---

## 6. Technical notes

- Extend `modules/docs/details/` with one file per area. Watch the 600-line
  limit — split by topic, not by convenience, and keep detail files under it.
- `DocDetail`/`DocDetailSection` need no schema change for waves A and B. A
  `table` block type may be worth adding for the reference pages rather than
  forcing tables into `items`.
- Keep `modules/docs/content.test.ts` passing; extend it to assert that every
  `detailSlug` referenced by an overview section resolves to a registered
  detail, so a missing page fails the build rather than 404ing.
- Documentation is content, not code — but it lives in typed TS modules here, so
  it is type-checked and lint-clean like everything else.


---

## 7. Delivery note — 2026-08-01

Waves C and D happened as intended: every phase from 6 onward shipped its detail
page as a completion requirement, and the security and privacy model landed with
Phase 9's RBAC and audit work.

Wave B's references are now in place — getting started, glossary, limits and
failure codes. `DocDetailSection` gained the `table` block this document
anticipated, and `content.test.ts` now checks the link graph in both directions
so an orphaned page fails the build.

**Still outstanding from Wave A:** the per-assertion-family reference pages in
§3.3. Assertions are documented as a single page rather than one page per
family, and the assertion index in §4 does not exist. That is the remaining
honesty debt in this plan.
