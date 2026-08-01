import type { DocDetail } from "../detail-types";

export const GLOSSARY_DETAIL: DocDetail = {
  slug: "glossary",
  overviewSectionId: "reference",
  title: "Glossary",
  description:
    "One definition per term, so the same word means the same thing in the UI, the CLI, and these docs.",
  intro: [
    "Several words here are overloaded in the wider industry — \"contract\" means two different things, and \"environment\" means three. This page fixes each one to a single meaning.",
    "Where a term is ambiguous elsewhere, the entry says what it is *not*, because that is usually the faster way to stop a misunderstanding.",
  ],
  sections: [
    {
      id: "core",
      title: "The core objects",
      table: {
        columns: ["Term", "Means"],
        rows: [
          ["Backend", "One API you test, with its own base URL, auth, endpoints, and tests. The unit almost everything is scoped to."],
          ["Endpoint", "One documented operation — a method and a path. Imported from a spec or authored by hand."],
          ["Test case", "One request plus the assertions that decide whether its response was correct."],
          ["Assertion", "A single deterministic check on a response. Assertions decide pass and fail; nothing else does."],
          ["Suite", "An ordered group of test cases, with its own stop-on-failure setting."],
          ["Workflow", "An ordered run with setup, test, and teardown phases, where a step can pass values to the next."],
          ["Run", "One execution and the immutable evidence it produced."],
          ["Report", "The readable view of a run: results, evidence, and expected-versus-actual."],
          ["Project", "Everything for one backend in a portable, credential-free file that can be committed."],
        ],
      },
    },
    {
      id: "contract",
      title: "The word \"contract\"",
      paragraphs: [
        "It means two unrelated things in this product, and telling them apart matters more than any other distinction here.",
      ],
      table: {
        columns: ["Term", "Means"],
        rows: [
          ["Contract (smart)", "A deployed on-chain program, tested from its ABI. Lives under Contracts in the workbench."],
          ["API contract", "The agreement between an API and its callers. Lives under Testing → Contracts. Nothing to do with a chain."],
          ["Consumer contract", "What one caller actually depends on — the statuses it handles and the fields it reads."],
          ["ABI", "The JSON description of a smart contract's functions and events. The only thing needed to test one here."],
        ],
      },
      note: "Phases 2 and 3 built smart-contract testing. Phase 8 built API contract testing. They share a word and nothing else.",
    },
    {
      id: "environment",
      title: "The word \"environment\"",
      table: {
        columns: ["Term", "Means"],
        rows: [
          ["Environment (testing)", "A named set of variables and secret aliases a run resolves templates against."],
          ["Environment (target)", "Where a run lands — local, development, staging, or production. Classified by URL, not by label."],
          ["Environment variable", "A value read from the process, such as CT_BASE_URL_BACKEND_BASE_URL. Never stored in a project."],
        ],
      },
    },
    {
      id: "quality",
      title: "Quality and coverage",
      table: {
        columns: ["Term", "Means"],
        rows: [
          ["Functional coverage", "Whether an endpoint is exercised at all."],
          ["Production-grade coverage", "The mean of seven dimensions: schema, headers, auth, routing, performance, data integrity, error body."],
          ["Baseline", "An approved immutable snapshot of a run, pinned against retention, that later runs are compared to."],
          ["Quarantine", "A case that still runs and still reports, but no longer decides the gate."],
          ["Flaky", "A case with repeated mixed outcomes and enough samples for that to mean something. Never inferred from one failure."],
          ["Run threshold", "A criterion over the whole run — p95, error rate, throughput — rather than over one response."],
          ["Spec quality", "How complete the documentation is. It bounds what coverage can honestly mean."],
        ],
      },
    },
    {
      id: "ai",
      title: "AI terms",
      table: {
        columns: ["Term", "Means"],
        rows: [
          ["Draft", "A proposed test case. It is saved disabled and never runs until a human enables it."],
          ["Provenance", "The model, prompt, version, cost, and hashes behind a generated artefact."],
          ["Fact vs hypothesis", "In an analysis: a fact cites evidence, a hypothesis is the model guessing. They are never merged."],
          ["Acceptance", "Drafts kept divided by drafts generated. Unmeasurable unless both halves are recorded."],
          ["Supervised agent", "A bounded loop that reads your project and proposes work. It cannot decide pass or fail."],
        ],
      },
    },
    {
      id: "operations",
      title: "Operations and security",
      table: {
        columns: ["Term", "Means"],
        rows: [
          ["Schedule", "A suite set to run on an interval. Needs an external caller to advance the clock."],
          ["Stale (schedule)", "A schedule that has stopped running. Reported separately, never counted as passing."],
          ["Runner", "A process you host that polls for work and executes it where the API is reachable."],
          ["Production approval", "Permission to run against one specific base URL, expiring after 30 minutes."],
          ["Persona", "An identity plus what it should be allowed to do. The unit of the authorisation matrix."],
          ["Finding", "An imported result from a scanner, with a triage state that survives the next scan."],
        ],
      },
    },
  ],
};
