import type { DocDetail } from "../detail-types";

export const AI_TESTING_DETAIL: DocDetail = {
  slug: "ai-assisted-testing",
  overviewSectionId: "ai-automation",
  title: "AI-assisted test drafting",
  description: "Generate review-only test ideas from bounded endpoint evidence without giving AI control of execution or pass/fail decisions.",
  intro: [
    "AI Runner is an authoring assistant around the deterministic test system. It proposes drafts; it cannot execute requests, save cases without approval, approve its own output, or decide whether a response passed.",
    "The model is selected by server policy. The browser sends the selected endpoint contract and coverage goals, while credentials, tokens, cookies, and stored response bodies remain excluded or redacted according to policy.",
  ],
  sections: [
    {
      id: "generate",
      title: "Generate grounded drafts",
      steps: [
        "Open Testing → AI Runner and choose an endpoint.",
        "Select relevant goals: happy path, negative inputs, authentication, boundaries, schema conformance, recovery, or performance.",
        "Choose Generate drafts and wait for the schema-validated response.",
        "Review warnings for requested goals that the endpoint documentation could not support.",
      ],
      note: "Better OpenAPI request and response evidence produces more precise drafts. AI is instructed not to invent routes, fields, statuses, credentials, or unsupported request variants.",
    },
    {
      id: "review",
      title: "Review every proposal",
      items: [
        { term: "Purpose and rationale", text: "Confirm the behavior is useful and supported by the endpoint contract." },
        { term: "Evidence references", text: "Verify the cited operation, parameter, request body, status, and body paths actually support the proposal." },
        { term: "Request variant", text: "Check whether the case removes auth, omits required input, changes types, or uses the default request." },
        { term: "Assertions", text: "Review statuses, paths, expected values, schema assumptions, and performance thresholds." },
        { term: "Risk and safety", text: "Do not approve destructive, load, or security-shaped behavior as an ordinary executable case." },
      ],
    },
    {
      id: "approve",
      title: "Approve into the test catalogue",
      paragraphs: [
        "Select only the drafts you want and approve them. Approved cases are saved disabled so a developer can inspect the materialized request and assertions before enabling execution. Provenance records the model, provider, prompt version, input hash, usage, cost source, and generation time.",
      ],
    },
    {
      id: "guardrails",
      title: "Safety and failure behavior",
      items: [
        { term: "Structured output", text: "Provider output must match the strict draft schema before it reaches the local adapter." },
        { term: "Grounding", text: "Unsupported proposals are omitted; a completely invalid response fails closed." },
        { term: "Privacy", text: "Server-owned routing and privacy policy prevent a browser request from widening spend or data sharing." },
        { term: "Budgets", text: "Token, output, price, cost, request, and timeout limits are enforced before and after completion." },
        { term: "Deterministic execution", text: "After approval, the normal runner—not the model—evaluates every assertion." },
        { term: "Actionable failures", text: "A failure names the property that disqualified the request — no structured-output support, an unlisted model, a privacy policy no endpoint satisfies — never a bare category." },
      ],
    },
    {
      id: "explain-failure",
      title: "Explain a failure",
      paragraphs: [
        "Open any completed run with failures and choose Explain. The analysis reads redacted evidence the server loads for itself, scoped to your team — never evidence the browser supplied — so the request can only name which run to look at, not what the model gets to see.",
        "Output separates grounded facts from hypotheses and labels the confidence of each. That distinction is the whole value: a fact cites the evidence it came from, a hypothesis is the model guessing, and collapsing the two would turn a guess into a finding.",
      ],
      note: "Every proposal is review-only. The analysis cannot change a verdict, edit a report, or run anything.",
    },
    {
      id: "coverage-gaps",
      title: "Prioritise coverage gaps",
      paragraphs: [
        "The gaps themselves are computed deterministically from the coverage taxonomy — no model is involved in finding them. What the model adds on the Quality tab is an ordering and a rationale, which is a judgement call and is presented as one.",
        "The project is mirrored to the server first and the snapshot is hashed on both sides. A mismatch is rejected, so an analysis can never be produced against a project that has since changed and send people to write tests for endpoints that no longer exist.",
      ],
    },
    {
      id: "supervised-agent",
      title: "Run the supervised agent",
      paragraphs: [
        "The agent takes an objective and works from the stored project: it can list endpoints, read a contract, list tests and suites, read past runs, explain failures, and propose drafts. Its scope is computed from what the backend actually contains, so a request cannot add anything to its own allowlist.",
        "Every run is capped in model calls, tool turns, test requests, spend, and wall-clock time, and can be cancelled mid-flight. The activity timeline shows each model turn and tool call in order, above the summary, because the summary is the least verifiable part of the output.",
      ],
      items: [
        { term: "Approval checkpoints", text: "Anything state-changing stops and waits. The confirmation is derived from the exact arguments, so approving one action never unlocks another." },
        { term: "Read-only by default", text: "Only enabled tests are reachable, destructive methods are refused outright, and drafting never persists." },
        { term: "Execution is configured, not assumed", text: "Without a server-side target for the backend the run tool fails closed with a reason rather than inventing a destination." },
        { term: "Still not the judge", text: "Deterministic assertions decide pass or fail. The agent can trigger a run and read its results; it cannot change them." },
      ],
    },
    {
      id: "draft-quality",
      title: "Is the generator worth its cost?",
      paragraphs: [
        "Generation volume is not a success measure — fifty drafts nobody keeps costs money and reviewer attention for nothing. The Quality tab reports acceptance, cost per accepted case, and the spend that bought nothing, broken down by model.",
        "Both halves are recorded: what the model produced and what a human kept. Until a generation has been recorded the panel says acceptance cannot be measured, rather than showing 100% from approvals alone.",
      ],
    },
    {
      id: "contract-drafts",
      title: "Contract drafts from an ABI",
      paragraphs: [
        "An ABI is public and value-free, so contract drafting needs no redaction pass — it needs narrowing. Only view and pure functions are described to the model, and every proposal is read-only, anonymous, and saved disabled.",
        "Output is validated against the ABI it was given, not merely against a schema: a well-formed case naming a function the contract does not declare, or an argument it does not take, is rejected rather than repaired.",
      ],
      note: "State-changing contract cases stay hand-authored on the contract page. Drafting one would invite approval without thinking about gas or irreversibility.",
    },
    {
      id: "proposed-repairs",
      title: "Repairs, proposed and never applied",
      paragraphs: [
        "When an intentional API change breaks assertions, the run report offers each repair as a before/after diff. Confidence comes from repetition across recent runs rather than from a model: a value stable for three runs is a contract change, a value that differs every run is a flaky test — and the second is never proposed.",
        "A proposal whose assertion has been edited since it was computed is skipped rather than forced, because the case may have moved on.",
      ],
    },
    {
      id: "suite-audit",
      title: "The periodic suite audit",
      paragraphs: [
        "Generation makes tests cheap to add, and cheap-to-add tests accumulate. The Quality tab reviews the suite itself and asks questions rather than issuing instructions: never run, never failed, not run recently, asserts nothing, asserts only shape, quarantined and forgotten, disabled.",
        "Nothing is deleted. \"Never failed\" is only reported once there is enough history for it to mean anything about the test rather than about the history.",
      ],
    },
  ],
};

export const PROJECT_PORTABILITY_DETAIL: DocDetail = {
  slug: "project-portability",
  overviewSectionId: "portable-projects",
  title: "Export and import testing projects",
  description: "Move portable API contracts and testing definitions between teammates without packaging hosts, credentials, or historical evidence.",
  intro: [
    "A testing-project manifest is a versioned, digest-checked snapshot of reusable definitions for one backend. It is designed for review and collaboration, not as a backup of secrets or run history.",
  ],
  sections: [
    {
      id: "included",
      title: "What the manifest contains",
      items: [
        { term: "Endpoint contracts", text: "Portable route, method, parameter, request-body, and response-schema evidence." },
        { term: "Testing definitions", text: "Cases, assertions, suites, workflows, environments with public values, and data tables." },
        { term: "Graph identity", text: "Stable IDs and references required to reconnect imported suites, steps, and cases." },
      ],
    },
    {
      id: "excluded",
      title: "What is deliberately excluded",
      items: [
        { term: "Connectivity", text: "Backend base URLs and environment-specific hosts." },
        { term: "Authentication", text: "Auth workflows, current tokens, cookies, and secret locators or values." },
        { term: "Evidence", text: "Run history, AI records, raw request or response samples, and local activity logs." },
        { term: "Credentials", text: "Credential-shaped content causes validation to fail instead of being exported as portable configuration." },
      ],
    },
    {
      id: "export",
      title: "Export a project",
      steps: [
        "Open Project from a backend Testing page.",
        "Review the scope and export the versioned JSON manifest.",
        "Store it in an approved collaboration location and treat it as internal API-contract material.",
        "Keep environment bootstrap instructions separately because the manifest excludes hosts and secrets by design.",
      ],
    },
    {
      id: "import",
      title: "Preview an import",
      steps: [
        "Choose a manifest and wait for strict size, version, digest, reference, and credential checks.",
        "Select an ID-conflict policy and inspect every dry-run action.",
        "Confirm only when additions, replacements, remaps, and skips match your intent.",
        "Configure the destination base URL, authentication, environment secrets, and disabled case review after import.",
      ],
    },
    {
      id: "conflicts",
      title: "Choose an ID-conflict policy",
      items: [
        { term: "Skip existing", text: "Preserves every local definition whose ID already exists. Best for routine sharing." },
        { term: "Replace", text: "Makes the portable definition authoritative for colliding IDs. Local request samples may be lost because they are not portable." },
        { term: "Import with new IDs", text: "Keeps both graphs by deterministically remapping imported IDs and their internal references." },
      ],
      note: "Always use the dry run. Replace is intentionally destructive to colliding local definitions even though the import itself is validated.",
    },
  ],
};
