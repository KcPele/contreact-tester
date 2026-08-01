import type { DocDetail } from "../detail-types";

export const GETTING_STARTED_DETAIL: DocDetail = {
  slug: "first-steps",
  overviewSectionId: "getting-started",
  title: "First steps",
  description:
    "A first API test and a first contract test, each end to end, plus what persists and what leaves your machine.",
  intro: [
    "Two short paths that produce something real rather than a tour. Each ends with a test that runs and a report you can read.",
    "The shape is the same either way: describe the thing, generate a starting point, run it, then read what came back. Most of the product is depth on those four steps.",
  ],
  sections: [
    {
      id: "first-api-test",
      title: "A first API test",
      steps: [
        "Open Backends and add a profile with your API's base URL. Point it at staging or a local server — a host that does not identify itself as non-production will ask for an approval later.",
        "Import an OpenAPI, Swagger, AsyncAPI, Protobuf, or GraphQL document. The format is detected from the content, and the preview scores the spec before anything is created.",
        "Open Testing → Tests, pick an endpoint, and choose Generate. You get a happy path, documented statuses, and negative cases derived from the spec — no model involved.",
        "Press Run. The report shows every assertion with expected and actual side by side.",
        "Open Runs → Quality to see coverage, what changed since the last run, and anything the API returned that the spec never documented.",
      ],
      note: "Nothing is generated from an example you did not supply. If the spec documents nothing, generation says so rather than inventing a case.",
    },
    {
      id: "first-contract-test",
      title: "A first contract test",
      steps: [
        "Open the workbench and add a contract: a name, the deployed address, the chain, and the full ABI JSON.",
        "The contract page splits the ABI into Read and Write. Zero-input getters are called automatically so you can see the contract's state immediately.",
        "Choose Generate on a read function to get cases derived from its signature — return types, bounds, and revert behaviour.",
        "Run them. A write always simulates first, and a mainnet write asks before it sends.",
      ],
      note: "This tests a deployed contract from its ABI. It is not a substitute for Foundry or Hardhat unit tests, and deliberately has no compiler, no coverage instrumentation, and no symbolic execution.",
    },
    {
      id: "where-things-live",
      title: "Where things live",
      paragraphs: [
        "Everything you configure persists in your browser. Signing in adds a team-scoped copy on your own server, which is what makes sharing and AI analysis possible — nothing goes anywhere else.",
        "The one thing that leaves deliberately is the requests you send, to the API you pointed them at. AI features send value-free structure to OpenRouter under a no-retention policy, and only when you invoke them.",
      ],
      items: [
        { term: "Stays in the browser", text: "Auth tokens, secret values, recorded traffic shape, and panel layout." },
        { term: "Synced when signed in", text: "Endpoints, tests, suites, workflows, and completed runs — to your server, team-scoped." },
        { term: "Committed on purpose", text: "The exported project: tests without hosts, credentials, or samples." },
      ],
    },
    {
      id: "next",
      title: "Where to go next",
      items: [
        { term: "Make it a gate", text: "Export the project, commit it, and run it in CI. See Headless testing." },
        { term: "Make the tests stronger", text: "Run thresholds, drift detection, and the spec lint. See Robust tests." },
        { term: "Find out who depends on it", text: "Record consumers and gate deploys on them. See API contracts." },
        { term: "Run it without watching", text: "Schedules, alerting, and runners. See Operations." },
      ],
    },
  ],
};
