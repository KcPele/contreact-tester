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
