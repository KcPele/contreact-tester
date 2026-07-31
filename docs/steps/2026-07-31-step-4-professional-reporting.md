# Step 4 — Professional Reporting

Date: 2026-07-31
Status: done — engine, UI, and docs
Plan: `../specs/2026-07-29-testing-platform-delivery-plan.md` (Phase 4)

## What it does

The Quality tab is now a report that explains state and change, in the order a
lead actually asks: **is the API healthy, what regressed, what is flaky, what is
untested, what did it cost.** A flat pass/fail table answers none of those, so
what changed leads and the raw history sits behind the Run history tab.

| File | Responsibility |
|---|---|
| `lib/testing/coverage-taxonomy.ts` | two-tier coverage, seven dimensions |
| `lib/testing/quarantine.ts` | quarantine lifecycle, gate exclusion |
| `lib/stores/quarantine-store.ts` | persisted per-backend quarantine |
| `lib/testing/quality-kpis.ts` | the five headline answers |
| `lib/testing/report-html.ts` | self-contained shareable artifact |
| `lib/testing/notifications.ts` | quiet-by-default chat notifications |
| `modules/testing/charts/*` | validated inline-SVG charts |
| `modules/testing/quality-*.tsx` | dashboard panels |

## 4.6 Coverage taxonomy

Functional coverage asks whether an endpoint is exercised at all.
Production-grade decomposes into schema, headers, auth, routing, performance,
data integrity, and error body — each scored independently across endpoints.

Three rules make the score mean something rather than inflate:

- **Existence is not integrity.** `body-path-exists` credits nothing;
  `body-path-equals` credits data integrity.
- **A without-auth case that expects success credits nothing.** Auth requires
  asserting a 401 or 403 — otherwise the case proves the request was sent, not
  that access control held.
- **Error body is credited only on a negative case.** Asserting a body on a
  happy path says nothing about the error contract.

Production-grade is the **mean of the seven dimensions**, so one strong
dimension cannot mask six absent ones. The endpoint gap list is the actual
deliverable: it turns a percentage into named work.

## 4.3 Quarantine lifecycle

A flaky test either blocks every merge or gets deleted; both lose the signal.
Quarantine is the third option — it keeps running and stays visible but stops
deciding the gate.

- Entry from the flaky list, with the reason recorded and timestamped.
- **Exit is always explicit.** Nothing leaves because time passed.
- Age is tracked; an entry nobody revisited within 14 days is marked stale.
- Re-quarantining keeps the original timestamp, so age stays honest.
- `summarizeGate` counts quarantined failures and reports them, but does not let
  them fail the gate — a report never claims a clean run when something failed.
- Release is suggested only on **confident** evidence of stability. Absent
  evidence is not evidence.

## 4.1 / 4.2 Change-first view and charts

KPI row leads, then comparison and quarantine side by side, then trends, then
coverage and flaky.

Charts follow the `dataviz` procedure. The theme's existing `--chart-*` tokens
were **validated and rejected** for a two-series chart: they are a single warm
ramp that fails the chroma floor (reads gray) and the lightness band. Rather
than ship a failing palette, the pair was snapped to passing steps:

```
node scripts/validate_palette.js "#bb7412,#126d99" --mode light --surface "#faf7ee"
  [PASS] Lightness band · [PASS] Chroma floor · [PASS] CVD separation ΔE 20.0
  [PASS] Normal-vision floor ΔE 26.3 · [PASS] Contrast vs surface
```

Both are now `--series-primary` / `--series-secondary` tokens, so no chart
hardcodes a colour. Latency uses two series with a legend; pass rate is one
series with no legend; the dimension chart is one measure across categories, so
it is single-hue with every bar directly labelled. Rate and duration are
**two charts, never a dual axis.**

## 4.4 Shareable artifact

The HTML export is one self-contained file — no script, no font, no stylesheet
fetched from anywhere — because reports travel as email attachments and have to
open on a machine with no network. Failing cases expand on open, passing ones
stay collapsed, and every failed assertion shows expected and actual side by
side rather than buried in a sentence. `<details>` provides the interaction, so
there is no JavaScript at all.

## 4.7 Notifications

`--notify <https-url> --notify-on always|on-failure`, defaulting to on-failure.
A bot that posts on every green run gets muted, and then it is not there for the
run that matters. https is required, and **a webhook failure never changes the
exit code** — a chat outage is not a test result.

## A metric deliberately removed

An AI draft-acceptance KPI was built and then taken out. Only approvals are
persisted, so approved ÷ generated would have computed to 100% forever. A
confident-looking false metric is worse than a missing one, so the KPI module
supports it but the dashboard does not pass it until draft telemetry exists.

The same principle runs through the KPI row: every measurement carries an
`available` flag and renders as a muted dash when absent. "Not measured" and
"measured zero" mean opposite things.

## Verification

**Gate:** 1936 tests (92 new), `tsc` clean, ESLint clean, `pnpm build` and
`pnpm build:cli` succeed, no file over 600 lines.

**Palette:** validated with the skill's script, not by eye — output above.

**HTML artifact:** generated through the built binary against a live local
server. 5,851 bytes, **0 external references**, expected/actual diff present,
failing case auto-opened, 4 provenance rows.

**Chart geometry:** exercised at the edges — 2 points, 20 varied, all-zero, and
a 10⁶ spike. Every point stays inside the plot box; the baseline is anchored and
no case produces NaN or overflow.

## Not done

- **No dark mode validation**, because the app has no dark mode — there is no
  `.dark` block and no theme provider. If one is added, the pair must be
  re-validated against the dark surface rather than flipped.
- **Retention is still a fixed 50-run cap** (`TEST_RUN_HISTORY_LIMIT`). 4.5's
  configurable policy and accepted-baseline approval flow are not built;
  `lib/testing/baselines.ts` still has no store or UI behind it.
- **Notifications are CLI-only.** There is no in-app webhook setting, so a
  browser run cannot notify.
- **Quarantine does not yet affect the CLI exit code.** `summarizeGate` exists
  and is tested, but the headless runner still fails on any failure regardless
  of quarantine state. Wiring it is small and belongs with the retention work.
- **The dashboard was not screenshotted in a browser.** Charts are verified by
  build, by geometry at the edges, and by a validated palette — not by eye
  against a real dataset behind auth.
