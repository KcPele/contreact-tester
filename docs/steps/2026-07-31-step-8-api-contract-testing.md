# Step 8 — API contract testing

Date: 2026-07-31
Status: done — engine, CLI, UI, and docs
Plan: `../specs/2026-07-29-testing-platform-delivery-plan.md` (Phase 8)

## What it does

This is the *other* meaning of "contract" — the agreement between an API and
the people who call it, nothing to do with ABIs.

A schema says which shapes are **legal**. A contract says which shapes somebody
**relies on**, and those are different sets. A provider can stay perfectly
schema-valid while deleting the one field a consumer reads. So the question
before a deploy is not "is the spec still valid?" but "does anything still
depend on what I removed?"

| File | Responsibility |
|---|---|
| `lib/spec-diff/schema-diff.ts` | 8.2 direction-aware schema comparison |
| `lib/spec-diff/spec-diff.ts` | 8.2 operation-level diff and classification |
| `lib/contracts-api/consumer-contract.ts` | 8.1 expectations and the deploy verdict |
| `lib/contracts-api/traffic-recording.ts` | 8.6 shape-only recording |
| `lib/contracts-api/lifecycle.ts` | 8.3 versioning and deprecation policy |
| `lib/auth/abilities.ts` | 8.3 RBAC via CASL |
| `lib/asyncapi/parse.ts` | 8.4 AsyncAPI 2.x/3.x |
| `lib/protobuf/parse.ts` | 8.4 Protobuf / gRPC |
| `lib/arazzo/arazzo.ts` | 8.5 workflow interchange |
| `lib/cli/diff-command.ts` | the gate in CI |
| `modules/testing/contracts/*` | the Contracts tab |

## 8.2 The idea the phase rests on

**Requests and responses break in opposite directions.**

Tightening a request breaks callers — a new required field is one they are not
sending. Loosening a response breaks them too — a field they read is suddenly
absent. A tool that treats "added a required property" as one thing regardless
of position calls half of these backwards, so `direction` is a required
argument to the schema comparison rather than an option.

The same asymmetry runs through enums (narrowing a request enum breaks senders;
widening a response enum breaks readers) and constraints (a tightened bound
demands more of whoever produces the value). Only a type change is breaking in
both directions, because neither side can absorb it.

Two verdicts are deliberately *not* breaking:

- **A removed request parameter.** Servers ignore inputs they dropped.
- **A new documented status.** It is a case callers do not handle, but it is
  not a promise withdrawn.

## 8.1 What consumers depend on

An expectation records the statuses a consumer handles and the response paths it
reads. Deliberately narrow: recording everything a response *contained* would
make every field load-bearing and the contract useless.

Verification answers the deploy question, and the consumer count sits beside the
verdict because **"safe" means every recorded consumer verified** — it says
nothing about consumers nobody recorded. An operation the provider documents too
thinly to check is reported as unverifiable rather than passing.

## 8.6 Traffic as shape, never content

The proxy already sees every request, which makes it the cheapest source of
truth about real usage. The expensive mistake would be storing what it saw.

So only paths and types are kept — `user.email` is recorded as a string field
that exists; its value never is. Credential-bearing inputs are dropped even by
name. Array indices collapse to `0` and identifiers in paths collapse to `{id}`,
so a list of fifty items is one shape and `/posts/42` is one operation rather
than two hundred.

Recording is **off by default and per backend**, so it is never left running on
an API somebody forgot about.

## 8.3 Governance

CASL was named in `CLAUDE.md` from the beginning and had never been installed.
It is now the single source for permissions: members author and run, admins get
the irreversible verbs — publish, deprecate, approve-production.

**Versions are derived, not typed.** Any breaking change is a major, any
additive change is a minor, nothing else is a patch. A requested version that
under-numbers a breaking change is rejected: shipping one as a patch means every
consumer's dependency range picks it up automatically. Over-numbering is a
judgement call and allowed.

Deprecation carries a sunset date, a reason, a replacement, and who decided —
and the release check enforces it. Removing an operation that was never
deprecated is the violation that matters most: it is the change that breaks a
consumer with no warning at all.

## 8.4 Beyond OpenAPI

Format is detected from **content, not extension**: a `.json` file can be
OpenAPI, Swagger, or AsyncAPI, and an extension is a guess about a file rather
than a fact about it.

AsyncAPI and Protobuf both import as `ParsedSpec`, so drift detection and the
spec lint work on them without knowing they exist. Neither is executable and
both say so — AsyncAPI has no request/response pair, and gRPC needs a transport
this tool does not speak yet.

Two judgements in the proto reader: 64-bit integers are declared as **strings**,
matching proto3 JSON encoding, because declaring them as numbers invites silent
precision loss; and nothing is marked required, because proto3 has no required
fields and claiming otherwise would make the diff report breaking changes the
wire format cannot express.

## 8.5 Arazzo

Import/export only, exactly as the plan specifies — the workflow engine is not
rebuilt around it while the tooling is immature. Anything Arazzo cannot express
(contract steps, poll semantics, conditions) is reported as a warning rather
than silently dropped, and import is a **preview, not an apply**: a step whose
operation cannot be matched is listed rather than guessed at.

## Verification

**Gate:** 1257 tests across 133 files, `tsc` clean, ESLint clean, `pnpm build`
and `pnpm build:cli` succeed.

**Live, through the built binary**, comparing two real exported projects where
`body` was removed, `title` stopped being guaranteed, and a required `tenant`
header was added:

```
  3 breaking · 0 additive · 1 operation(s) compared
  BREAKING  GET /posts/{id}  header:tenant: New required header parameter "tenant".
  BREAKING  GET /posts/{id}  response.200.body: Property "body" was removed.
  BREAKING  GET /posts/{id}  response.200.title: "title" is no longer guaranteed.

  FAIL  web-app — 2 violation(s), 1 expectation(s) verified
  NOT safe to deploy: 2 violation(s).
EXIT=1
```

All three gate behaviours confirmed: identical versions exit 0, breaking changes
without consumers or `--fail-on-breaking` exit 0 while saying nothing is known,
and `--fail-on-breaking` exits 1.

## Not done

- **Consumer contracts are browser-local.** They persist per browser and travel
  to CI as a hand-exported file. Storing them server-side, team-scoped, the way
  Step 7's evidence works, would make the gate authoritative rather than
  advisory.
- **AsyncAPI and Protobuf are documentation-only.** Both import and lint and
  diff correctly; neither executes. That is Phase 12.
- **Arazzo import does not create workflows.** It previews and matches; turning
  a matched plan into cases and a workflow is still manual.
- **The proto parser is a subset.** `service`, `rpc`, and `message` only —
  imports are unresolved, `map` fields are skipped, and options and extensions
  are ignored. Each is reported rather than silently dropped.
- **RBAC is defined but only enforced on deprecation.** The ability set covers
  publish and approve-production; no route consults it yet, and there is no
  audit event stream. That belongs with Phase 9's operations work, where
  production approvals live.
- **No traffic-derived draft cases.** 8.6 feeds consumer contracts; turning the
  same samples into draft test cases reuses Step 6's suggestion engine and was
  left out to keep this step's scope honest.
