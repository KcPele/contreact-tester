# Step 9 — Operations

Date: 2026-08-01
Status: done — engine, API, CLI, UI, and docs
Plan: `../specs/2026-07-29-testing-platform-delivery-plan.md` (Phase 9)

## What it does

Everything up to now runs because somebody pressed a button. This is what runs
when nobody is watching — and the hard part is not the execution, it is being
honest about what was and was not observed.

| File | Responsibility |
|---|---|
| `lib/testing/scheduling.ts` | 9.1 dueness, staleness, monitoring |
| `lib/testing/alerting.ts` | 9.2 when *not* to send |
| `lib/testing/schedule-store.ts` | persisted schedules and alert state |
| `app/api/testing/schedules/tick` | the external clock |
| `lib/mock/virtualisation.ts` | 9.3 scenarios and stateful mocking |
| `lib/runner/job-queue.ts` | 9.4 leased jobs for private networks |
| `lib/cli/agent-command.ts` | 9.4 the runner loop |
| `lib/testing/credential-vault.ts` | 9.5 one alias surface, incl. mTLS |
| `lib/auth/authorize.ts`, `audit.ts` | 9.6 enforcement and the record |
| `lib/testing/environment-policy.ts` | 9.6 production approvals |

## 9.1 A scheduler that admits it needs a clock

A serverless app has no long-lived timer. Pretending otherwise produces a
scheduler that works in development and silently stops in production, so the
schedule is *stored* and an external caller advances it.

That makes lateness a fact rather than a hidden failure. The consequence worth
stating: **a schedule that stopped running is `stale`, not `passing`.** It would
otherwise keep its last green result forever and the monitor would report health
it never measured — and uptime excludes stale schedules for the same reason.

Ticks are bounded and drain most-overdue-first: firing fifty backlogged suites
would take longer than the next interval and never catch up. `lastRunAt` is
written even when the run failed, or a permanently failing schedule would fire
on every tick.

## 9.2 Alerting is mostly about not sending

The failure mode is volume. A monitor that fires on every run of a broken
endpoint trains people to ignore it, and then it is not there for the outage
that matters.

- **Two failures before the first alert.** One failure is as likely to be a
  blip as an outage.
- **Deduplicated by which cases fail**, not by whether something failed. Two
  runs failing the same three cases are one incident; a fourth case joining is
  new information and re-alerts immediately.
- **Recovery is always sent.** An unclosed incident is the other way a monitor
  loses trust.

## 9.3 Mocks that misbehave on purpose

A mock that always returns the happy path only proves a client works when
nothing goes wrong. Six scenarios — slow, error, rate-limited, unavailable,
empty, documented — plus stateful mode where writes are remembered so
create-then-read works.

Everything is **explicit and deterministic**. A mock that randomly failed 5% of
requests would make a red build impossible to reproduce, so failure is selected
rather than sampled, and generated ids derive from the payload so a replayed
suite stays reproducible.

The delay is *returned by* the handler rather than slept inside it, which keeps
the handler pure and latency injection testable.

## 9.4 Runners for networks we cannot reach

The direction is inverted: the runner polls out rather than being called in, so
a private network needs no inbound firewall rule — usually the entire reason a
self-hosted runner is wanted.

A claim is a **lease, not a lock**: a runner that dies mid-job would otherwise
strand it forever, so an expired claim becomes claimable again. Tokens are
compared in constant time and stored only as a hash, so a lost token is replaced
rather than recovered.

The job carries a project, never a target. The base URL and secrets come from
the runner's own environment, so the control plane never learns the private
address it is testing.

## 9.5 One credential surface

Tokens, API keys, RPC URLs, base URLs, and now client certificates resolve the
same way: an alias in the project, the value in the environment, prefixed by
kind so one alias cannot be read as the wrong sort of thing.

mTLS required a real client: Node's `fetch` is undici, and undici takes TLS
material from a dispatcher rather than request options, so `undici` is now a
direct dependency rather than a hand-rolled second HTTP path. PEM shape is
checked early — malformed material otherwise fails deep in the TLS stack with an
opaque error. Verification stays on unless explicitly disabled.

## 9.6 Enforcement, approvals, and the record

CASL was *defined* in Step 8 but consulted nowhere. Now `authorize()` gates
privileged routes, and every decision is audited — **including refusals**, which
are the more useful half: a repeated denial is either a permission somebody
needs or somebody probing, and neither shows in a log of successes.

Production is classified **by URL**, because the URL decides where traffic
lands and a label saying "staging" on a production host protects nobody. A host
that identifies itself as non-production is believed; a host that says nothing
is treated as production. Approvals name one base URL and expire — a blanket,
non-expiring yes is indistinguishable from having no gate.

Approvals are stored *as audit events* rather than in their own table: an
approval is an audit fact, and two records of the same decision eventually
disagree.

## Verification

**Gate:** 1297 tests across 136 files, `tsc` clean, ESLint clean, `pnpm build`
and `pnpm build:cli` succeed.

**Live, through the built binary.** Stateful mocking:

```
POST /posts {"title":"hello"}  →  201 {"id":"b57991e1","title":"hello"}
GET  /posts/b57991e1           →  200 {"id":"b57991e1","title":"hello"}
GET  /posts                    →  200 [{...}]
GET  /posts/000000             →  404
```

Scenarios, measured rather than asserted:

```
--scenario rate-limited  →  HTTP/1.1 429, retry-after: 1
--scenario slow          →  elapsed: 2055ms
--scenario empty         →  []
```

## Not done

- **No live scheduler run.** The tick endpoint, alert decisions, and staleness
  are covered by tests against the real code paths, but nothing has been driven
  by an actual cron over hours. That needs a deployed instance.
- **mTLS is not verified against a real mutual-TLS server.** Resolution,
  validation, and dispatcher construction are tested; the handshake is not.
- **Advanced virtualisation stops short of scenario switching per request.**
  A scenario is chosen when the mock starts. Switching mid-flight from the app
  would need the in-app mock to hold state it currently does not.
- **Alert routing is one webhook per schedule.** No severity-based routing, no
  paging integrations, no escalation.
- **RBAC covers the routes added in Steps 8 and 9.** Older endpoint, test, and
  suite routes still authenticate without consulting an ability — they are all
  member-level actions today, so nothing is currently unguarded that should be,
  but the coverage is not uniform.
- **Runner jobs are never garbage-collected.** Completed rows accumulate; the
  retention policy that exists for runs has no equivalent here.
