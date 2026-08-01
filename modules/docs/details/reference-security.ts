import type { DocDetail } from "../detail-types";

export const SECURITY_MODEL_DETAIL: DocDetail = {
  slug: "security-and-privacy",
  overviewSectionId: "reference",
  title: "Security and privacy model",
  description:
    "What is stored, what is redacted, what leaves your machine, and what is deliberately never collected. The page to hand a security reviewer.",
  intro: [
    "This tool holds credentials for your APIs and sees every response they return. That makes it a target, so the design question throughout has been what *not* to keep.",
    "Everything below is a property of the code rather than a policy statement. Where a guarantee is enforced by a specific mechanism, the mechanism is named.",
  ],
  sections: [
    {
      id: "tracing",
      title: "Correlating with your traces",
      paragraphs: [
        "Every request carries a W3C `traceparent` header, and the id is recorded in the run evidence. A failing assertion then links straight to the span your backend recorded, instead of being correlated by guessing from timestamps.",
        "No OpenTelemetry SDK is involved. The header is a documented 55-character format, so emitting one needs no dependency, no exporter, and no collector — and anything that reads W3C trace context picks it up.",
      ],
      items: [
        { term: "One trace per request", text: "A suite is not a distributed transaction. Grouping fifty unrelated calls under one id makes every one of them harder to find." },
        { term: "The server's id wins", text: "When a backend echoes the header back, that id is shown — it is the one the server actually recorded against." },
      ],
    },
    {
      id: "where-data-lives",
      title: "Where data lives",
      table: {
        columns: ["Data", "Stored", "Leaves the machine"],
        rows: [
          ["Endpoints, tests, suites, workflows", "Browser local storage; server when signed in", "Only to your own server"],
          ["Auth tokens and secrets", "Browser only, per backend profile", "Only to the API you are testing"],
          ["Run evidence", "Browser; mirrored server-side for AI analysis", "Only to your own server"],
          ["Recorded traffic shape", "Browser only, off by default", "Never"],
          ["Requests you send", "Not stored beyond the run", "To the API under test, via the app's proxy"],
          ["AI prompts", "Not stored", "To OpenRouter, under a no-retention routing policy"],
          ["Audit events", "Server only, never written by a client", "Never"],
        ],
      },
      note: "The proxy exists to escape CORS, not to inspect traffic. It forwards an allowlisted set of headers and does not persist request or response bodies.",
    },
    {
      id: "redaction",
      title: "Redaction",
      paragraphs: [
        "Evidence is redacted on the way *into* storage, not on the way out to a screen. A report that only hides a token while rendering would still contain it in an export, in local storage, and in anything that reads either.",
      ],
      items: [
        { term: "Header names", text: "authorization, cookie, api-key, and their common variants are replaced wherever they appear." },
        { term: "Known values", text: "Any configured token or secret value is replaced by its text, so it is caught even in a body that never named it." },
        { term: "Body keys", text: "password, secret, token, private key, session, and similar are replaced by key name." },
        { term: "Query strings", text: "access_token, api_key, signature, and similar are stripped from recorded URLs." },
        { term: "TLS material", text: "Client certificates and keys are offered for redaction so they never reach a report." },
      ],
    },
    {
      id: "portable",
      title: "What a committed project excludes",
      paragraphs: [
        "The portable manifest is designed to be committed to a repository and reviewed in a pull request. Its value comes from what it refuses to carry.",
      ],
      items: [
        { term: "No base URLs", text: "Only an opaque reference the runner resolves from the environment." },
        { term: "No credentials", text: "Secret aliases only. Credential-shaped content fails validation rather than exporting." },
        { term: "No samples", text: "Request and response bodies, examples, and defaults are stripped." },
        { term: "No history", text: "Runs, AI records, and activity stay out." },
        { term: "Digest-protected", text: "A SHA-256 content digest covers everything, so a hand-edited threshold or quarantine entry is rejected." },
      ],
      note: "This is also why headless runs carry less than browser runs: the same exclusions that make a project safe to commit make it thinner to execute.",
    },
    {
      id: "ai-boundary",
      title: "What the AI receives",
      paragraphs: [
        "The model sees value-free structure. Endpoint shapes, parameter names and types, documented statuses, and assertion outcomes — never a token, a cookie, a customer record, or a response body.",
        "Evidence is loaded by the server, scoped to your team, and never accepted from the request. That indirection is the control: a caller that supplied its own evidence could ask the model about anything at all.",
      ],
      items: [
        { term: "Routing policy", text: "Zero data retention and no training on prompts are required of the provider endpoint. No free endpoint currently satisfies this." },
        { term: "User identity", text: "A salted hash, so the provider gets a stable key for abuse limits without a real account id." },
        { term: "Prompt injection", text: "Untrusted documentation is sanitised and fenced, and instruction-shaped lines are removed." },
        { term: "No authority", text: "The model cannot decide pass or fail, save a case, approve its own output, or run anything unattended." },
      ],
    },
    {
      id: "execution-safety",
      title: "Execution safety",
      items: [
        { term: "Production is the default", text: "A target that does not identify itself as non-production requires an approval naming that exact URL, expiring after 30 minutes." },
        { term: "Writes are simulated first", text: "A contract write simulates before sending, and headless runs skip writes entirely — signing needs a wallet the runner does not have." },
        { term: "Destructive methods", text: "The agent refuses DELETE outright, and stops for approval on anything state-changing." },
        { term: "Mocks bind to loopback", text: "A mock serves your machine and your pipeline, never a network." },
        { term: "Security checks send nothing", text: "Every OWASP check reads existing evidence. There is no active scanner to point at the wrong host." },
      ],
    },
    {
      id: "access",
      title: "Access control and audit",
      paragraphs: [
        "Roles are enforced in the route, not only in the UI. A hidden button is a courtesy — anyone can send the request anyway — so every privileged route asks the same rule set, and there is no second copy of the policy to drift.",
      ],
      table: {
        columns: ["Action", "Member", "Admin"],
        rows: [
          ["Author endpoints, tests, suites, workflows", "Yes", "Yes"],
          ["Run against non-production", "Yes", "Yes"],
          ["Approve a production target", "No", "Yes"],
          ["Deprecate an operation", "No", "Yes"],
          ["Schedule runs, register runners", "No", "Yes"],
          ["Read the audit trail", "Yes", "Yes"],
        ],
      },
      note: "Refusals are audited alongside successes. A repeated denial is either a permission somebody needs or somebody probing, and neither is visible in a log of successes only.",
    },
    {
      id: "not-collected",
      title: "What is never collected",
      paragraphs: [
        "There is no telemetry, no analytics beacon, and no usage reporting. Nothing about how you use this tool is sent anywhere, and there is no code that could be enabled to change that.",
        "Recorded traffic is the one place real usage is observed, and it is off by default, per backend, and stores paths and types rather than values — credential-bearing inputs are dropped even by name.",
      ],
    },
  ],
};
