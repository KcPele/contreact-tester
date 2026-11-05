import type { DocDetailSlug } from "./detail-content";

export type DocSection = {
  id: string;
  title: string;
  paragraphs: string[];
  bullets?: { term: string; text: string }[];
  code?: string;
  detailSlug?: DocDetailSlug;
};

export const DOC_SECTIONS: DocSection[] = [
  {
    id: "getting-started",
    title: "Getting started",
    detailSlug: "first-steps",
    paragraphs: [
      "Tester's Workbench generates an Etherscan-style interaction page from any contract ABI, and wires your backend's signature endpoints straight into write calls. Open the Workbench, click Add Contract, and paste a name, the deployed address, the chain, and the full ABI JSON array. Generate takes you to the contract page.",
      "Everything you configure — contracts, endpoints, auth settings, panel layout, drag bindings — persists in your browser. Nothing leaves your machine except the requests you fire.",
    ],
  },
  {
    id: "contract-pages",
    title: "Contract pages",
    detailSlug: "contract-interactions",
    paragraphs: [
      "Each contract page splits the ABI into Read and Write tabs. Zero-input getters are called automatically and shown in the Contract state card. Every function renders typed, validated inputs derived from the ABI — addresses, integers with range checks, bytes with length checks, booleans, tuples as grouped fieldsets, and arrays as add/remove rows.",
    ],
    bullets: [
      {
        term: "Query",
        text: "calls a read function; the result becomes a draggable value.",
      },
      {
        term: "Write",
        text: "simulates first, then sends through your wallet and waits for the receipt. Decoded event logs appear under the confirmation.",
      },
      {
        term: "Estimate gas",
        text: "fetches gas units and current gas price; reverts surface their reason — a free pre-flight check.",
      },
      {
        term: "Copy calldata",
        text: "copies the ABI-encoded calldata for the current inputs.",
      },
    ],
  },
  {
    id: "contract-testing",
    title: "Contract testing",
    detailSlug: "contract-testing",
    paragraphs: [
      "Any function call you configure can be captured as a saved test case: the signature, its exact inputs, an execution mode, and a caller identity. Cases live in the Tests tab of the contract page and reuse the same run and report model as backend tests.",
      "Assertions compare the ABI way — BigInt-safe so uint256 ranges never lose precision, decimal-aware so \"1.0\" matches 1, and checksum-insensitive so addresses match regardless of casing.",
    ],
    bullets: [
      {
        term: "Save as test",
        text: "captures the current validated inputs of any function card as a test case.",
      },
      {
        term: "Assertions",
        text: "expand a case to add return-value, revert, event, state-delta, gas, receipt, and ABI-shape checks, filtered to its execution mode.",
      },
      {
        term: "Modes",
        text: "read calls state, simulate runs without mining, and write always requires an explicit per-run opt-in.",
      },
    ],
  },
  {
    id: "panels",
    title: "Floating panels",
    paragraphs: [
      "Use the Open contract menu on a contract page to open any other registered contract in a floating panel — drag it by its title bar, resize from any edge, minimize it to the bottom taskbar, or close it. The Contract state, Read functions, and Write functions cards each have their own pop-out button, and the Backend panel can be floated or minimized too. Panel layout persists across reloads.",
      "Values drag between everything: a result read in one panel can drop onto an input in another panel, onto the main page, or into an endpoint body.",
    ],
  },
  {
    id: "backend-auth",
    title: "Backend & authentication",
    detailSlug: "backend-authentication",
    paragraphs: [
      "Backends are named profiles — a base URL, its auth flows, its token, and its endpoints. Each contract is assigned a profile: pick an existing one from the selector to reuse everything (including the session token), duplicate it as a starting point for a different backend, or create a fresh one. Editing a profile only affects the contracts assigned to it.",
      "Endpoint paths resolve against the profile's base URL. All requests go through a local proxy route, so CORS never gets in the way and the profile's bearer token is attached automatically after sign-in.",
      "Wallet sign-in is a fully editable chain of steps. Each step has a path and a key/value request body; add as many steps as your backend needs, reorder them with the arrows (a step's saved response moves with it), and mark any step to request a wallet signature of a message from its response. The token is read from the last step's response at the configurable token path. Defaults match the qrrent backend's two-step flow.",
      "After a sign-in run, each step shows its last response inline — reference any field in a later step's body with an order-based placeholder.",
    ],
    bullets: [
      {
        term: "{{wallet}}",
        text: "the connected wallet address.",
      },
      {
        term: "{{signature}}",
        text: "the wallet's signature from the most recent signing step.",
      },
      {
        term: "{{chainId}}",
        text: "the connected chain id — sent as a number when the value is exactly this placeholder.",
      },
      {
        term: "{{fingerprint}}",
        text: "a stable per-browser device id, for backends that require one (e.g. x-api-fingerprint).",
      },
      {
        term: "{{step1.data.nonce}}",
        text: "any field from an earlier step's response, by current step order — reordering steps re-points these automatically.",
      },
      {
        term: "Email / password",
        text: "uses the exact same step-chain editor — add OTP or refresh steps, reference earlier responses, and click the token in the last step's response to set the token path.",
      },
    ],
  },
  {
    id: "endpoints",
    title: "Endpoints & Play",
    detailSlug: "endpoint-configuration",
    paragraphs: [
      "Add an endpoint with a method, URL or path, and a JSON body — the form opens as a floating panel you can move anywhere, and its Format button pretty-prints the body (it even fixes unquoted keys and trailing commas). The saved body renders on the card as editable fields — each one is also a drop target. Hitting Play refreshes every bound body field from its source, sends the request, and flattens the JSON response into a draggable field tree.",
      "Big numbers are safe end to end: responses are parsed losslessly, so a uint256 amount or deadline keeps every digit when you drag it.",
      "Endpoint bodies understand the same placeholders as auth chains: {{wallet}}, {{chainId}}, {{fingerprint}}, {{token}}, and {{step2.data.nonce}} — any field from the signed-in auth flow's step responses. They're substituted at send time, so the saved body keeps the template and every Play resolves fresh values. Each endpoint card can also pop out into its own floating panel.",
    ],
  },
  {
    id: "swagger-import",
    title: "Import Swagger / OpenAPI",
    detailSlug: "openapi-import",
    paragraphs: [
      "On a backend page, click Import OpenAPI to create endpoints from an OpenAPI 3.x or Swagger 2 JSON document. Choose a local JSON file, fetch a public HTTP or HTTPS JSON URL, or paste the document, then preview the specification. Nothing is added during preview.",
      "Choose the server that should become the backend base URL, filter operations by tag, and review each proposed add or update. Select only the routes you want and confirm the import. Existing endpoints are matched deterministically, so a later import can update contract metadata without creating duplicate routes.",
      "Imported endpoints retain bounded parameter, request-body, response, content-type, and schema evidence. That metadata powers generated boundary cases and contract assertions; examples and unsafe or oversized schema fragments are skipped rather than trusted blindly.",
    ],
    bullets: [
      {
        term: "Preview first",
        text: "Inspect the operation count, server, tags, warnings, and exact add/update plan before changing the backend.",
      },
      {
        term: "Selective import",
        text: "Import a whole service or only the operations relevant to the current testing workspace.",
      },
      {
        term: "Re-import safely",
        text: "Review updates when the API contract changes; manual request samples and credentials are not inferred from the specification.",
      },
    ],
  },
  {
    id: "testing-overview",
    title: "Automated backend testing",
    paragraphs: [
      "Open Testing from the main navigation and choose a backend. Each backend has four focused areas: Tests for authoring and execution, Suites for bulk organization and data-driven workflows, Runs & reports for evidence and quality analytics, and AI Runner for reviewed AI-assisted drafts.",
      "Tests use the same backend profile, base URL, proxy transport, authentication flow, and endpoint materialization as Play. A result is decided only by deterministic assertions. Expected 4xx responses can pass when they match the case; transport failures and unexpected server errors remain visible failures.",
    ],
    bullets: [
      {
        term: "Tests",
        text: "Generate, add, edit, duplicate, enable, disable, run, and delete any number of cases per endpoint.",
      },
      {
        term: "Suites",
        text: "Order reusable cases, stop on failure when desired, run workflows, and manage environments and data tables.",
      },
      {
        term: "Runs & reports",
        text: "Inspect immutable redacted evidence, assertion outcomes, regressions, latency, flaky behavior, and API coverage.",
      },
      {
        term: "AI Runner",
        text: "Create review-only drafts using the server-configured model; nothing is saved or executed until you approve it.",
      },
    ],
  },
  {
    id: "test-generation",
    title: "Generate comprehensive test cases",
    detailSlug: "test-generation",
    paragraphs: [
      "In Testing → Tests, click Generate beside an endpoint. The preview combines baseline behavior, missing authentication, one-at-a-time required-input omissions, valid schema boundaries, and invalid schema boundaries. Choose the categories you need, set a replay seed, cap the case count, define latency and payload budgets, and configure the 4xx statuses accepted for rejected input.",
      "Generation is deterministic and idempotent: the same endpoint, options, and seed produce the same stable cases. Re-running generation updates untouched generated definitions instead of duplicating them. Unsupported formats, recursive schemas, impossible constraints, unsafe keys, and cases beyond the configured budget appear as explicit skips.",
      "Cases that structurally remove or alter request values are disabled by default. Review their target and mutation badges before enabling them, especially on state-changing endpoints.",
    ],
    bullets: [
      {
        term: "Baseline",
        text: "Checks documented success behavior, content type, response schema, latency, payload size, and protection against unexpected 5xx responses.",
      },
      {
        term: "Required inputs",
        text: "Omits each required path, query, header, cookie, or body property independently so one failure cannot hide another.",
      },
      {
        term: "Boundaries",
        text: "Covers representable types, formats, enums, strings, numeric limits, arrays, objects, nullability, and schema composition with a stored seed.",
      },
      {
        term: "Safety",
        text: "Credential-like targets, prototype keys, conflicting mutations, unsafe methods, and oversized plans fail closed.",
      },
    ],
  },
  {
    id: "assertions",
    title: "Assertions & reusable templates",
    detailSlug: "assertions",
    paragraphs: [
      "Open a test case to add as many assertions as the behavior requires. Assertions are independent and can be disabled without deletion. Each result records the normalized rule, expected value, actual value, and a readable pass or failure message.",
      "Click Templates in the test editor to apply a validated policy pattern instead of rebuilding common checks. Templates cover response envelopes, pagination, caching, CORS, cookies, security headers, observability, lifecycle behavior, rate limits, resource shapes, time freshness, schemas, latency, and payload budgets. Applying the same template again updates its stable assertions rather than duplicating them.",
    ],
    bullets: [
      {
        term: "HTTP",
        text: "Exact, allowed, forbidden, class, and range statuses; header presence/value/pattern; content type; and cookie checks.",
      },
      {
        term: "Body values",
        text: "Path presence, equality, type, nullability, string rules, numeric comparison/ranges, dates, and freshness.",
      },
      {
        term: "Collections",
        text: "Length, membership, subset, set equality, ordering, uniqueness, and required-property coverage.",
      },
      {
        term: "Contracts & budgets",
        text: "Whole-body or subtree JSON Schema, response-time ceilings, and exact raw payload-size limits.",
      },
    ],
  },
  {
    id: "suites-workflows",
    title: "Suites, environments & workflows",
    detailSlug: "suites-and-workflows",
    paragraphs: [
      "Use Testing → Suites to group cases into an ordered suite. Drag cases into the intended order, enable stop-on-failure when later calls depend on earlier ones, and run the suite from its card. Bulk controls can generate baseline cases across selected endpoints and change their enabled state together.",
      "Under Environments & data, create named environments with public variables and reference-only secrets, then choose the active environment for a backend. Data tables import or export CSV rows and let the same workflow run against many inputs without copying cases.",
      "Workflows connect setup, test, and teardown steps. Steps can have run conditions, conservative retry behavior, response extractions, and typed runtime variables. Teardown marked safe after cancellation still runs, while secret values remain references and report evidence stays redacted.",
    ],
    bullets: [
      {
        term: "{{env.name}}",
        text: "Resolve a public value from the selected environment.",
      },
      {
        term: "{{data.column}}",
        text: "Resolve the current enabled data-table row.",
      },
      {
        term: "{{secret.name}}",
        text: "Resolve a configured runtime secret reference without storing its value in the test definition.",
      },
      {
        term: "Runtime extraction",
        text: "Capture a status, header, or body path from one step and use it in later workflow conditions or requests.",
      },
    ],
  },
  {
    id: "running-tests",
    title: "Run automated tests",
    detailSlug: "running-tests",
    paragraphs: [
      "Run one case from its row, every enabled case for an endpoint, a suite, a workflow, or all enabled tests for the backend. The runner executes deterministically through the existing proxy and auth path, shows live progress, and offers cancellation while a run is active.",
      "Each request has a timeout and bounded retry policy. Retries are conservative and intended for transient statuses such as 429 or 503, not assertion failures. Workflows preserve step and iteration evidence; a suite with stop-on-failure marks the untouched remainder as skipped instead of silently dropping it.",
    ],
    bullets: [
      {
        term: "Passed",
        text: "The request completed and every enabled deterministic assertion passed, including tests that intentionally expect an error response.",
      },
      {
        term: "Failed",
        text: "The request completed but one or more assertions did not match the response.",
      },
      {
        term: "Error",
        text: "Transport, timeout, configuration, or execution failed before a valid assertion outcome could be produced.",
      },
      {
        term: "Skipped",
        text: "The case was disabled, its workflow condition was false, or an earlier stop-on-failure prevented execution.",
      },
    ],
  },
  {
    id: "reports-quality",
    title: "Reports, evidence & quality",
    detailSlug: "reports-and-quality",
    paragraphs: [
      "Every completed run becomes an immutable report under Testing → Runs & reports. Select a run to see summary counts, duration, each case, every assertion result, and the bounded resolved request and response evidence. Credentials and sensitive headers are redacted before persistence.",
      "Re-run the whole report or one failed case after a fix. Copy a shell-safe cURL command from the redacted request, or export the report as JSON, JUnit XML, or self-contained HTML for CI and sharing. Delete one report or clear history with confirmation when it is no longer needed.",
      "Open the Quality tab for pass/failure trends, p50 and p95 latency, latest-run regressions and fixes, flaky-test confidence, and endpoint/OpenAPI coverage by operation, status, negative behavior, and live execution.",
    ],
  },
  {
    id: "ai-automation",
    title: "AI-assisted testing",
    detailSlug: "ai-assisted-testing",
    paragraphs: [
      "AI Runner uses the model configured on the server. Model selection is intentionally not exposed in the UI right now. Choose an endpoint and coverage goals to generate schema-validated drafts grounded in bounded endpoint evidence.",
      "Drafts show their proposed assertions, risk, safety notes, and provenance. Review and explicitly approve selected drafts before they enter the test catalogue; approved AI cases are disabled initially. AI never decides whether a test passed, never receives credentials, and cannot bypass the deterministic runner's scope, confirmation, or budget controls.",
      "Failure explanation and coverage-gap analysis are bounded, redacted assistants around deterministic results. Both read evidence the server loads for itself, scoped to your team, so a request names which run or backend to look at and never what the model gets to see.",
      "A supervised agent can take an objective and work from the stored project under caps on model calls, tool turns, test requests, spend, and time. Anything state-changing stops for explicit approval, its activity is shown in order, and deterministic assertions still decide pass or fail.",
    ],
    bullets: [
      {
        term: "Actionable failures",
        text: "an AI error names the property that disqualified it — no structured-output support, an unlisted model — instead of a bare category.",
      },
      {
        term: "Explain and prioritise",
        text: "explain a failed run, and order the deterministic coverage gaps by what matters, with citations.",
      },
      {
        term: "Contract drafts",
        text: "read-only cases proposed from an ABI, validated against that ABI, saved disabled.",
      },
      {
        term: "Proposed repairs",
        text: "when an intentional change breaks assertions, each repair is a before/after diff you accept or ignore.",
      },
      {
        term: "Suite audit",
        text: "surfaces tests that never run, never fail, assert nothing, or have sat quarantined — as questions, not deletions.",
      },
    ],
  },
  {
    id: "portable-projects",
    title: "Export or import a testing project",
    detailSlug: "project-portability",
    paragraphs: [
      "From any backend Testing page, click Project. Export downloads a versioned JSON manifest containing that backend's portable endpoint contracts, cases, suites, workflows, environments, and data tables. It deliberately excludes base URLs, auth configuration, tokens, secret locators and values, run history, AI records, and raw request or response samples.",
      "On Import, choose a JSON manifest and select an ID conflict policy. Skip existing preserves local definitions, Replace substitutes colliding definitions with their portable versions, and Import with new IDs keeps both by remapping the imported graph. Review the complete dry-run action list, then explicitly confirm the import.",
      "Replace is intentionally destructive to local request samples because portable manifests do not carry them. Use Skip for routine sharing, Rename when comparing variants, and Replace only when the portable contract should become authoritative. Imports are size-bounded, strict, digest-checked, and rejected on malformed references, unsafe keys, cross-backend collisions, or credential-shaped content.",
    ],
  },
  {
    id: "bindings",
    title: "Drag & drop bindings",
    paragraphs: [
      "Dropping a value doesn't just copy it — it creates a live binding. When the source produces fresh data (you re-Play the endpoint, re-Query the read), every bound input and body field updates automatically. Bound fields show a brass chip naming their source; a dashed chip means the source hasn't run this session yet (stale).",
      "Sources: endpoint response fields, read results, contract state values, tx hashes, decoded event args. Targets: any function input, any endpoint body field. Whole arrays can drop onto array parameters to populate rows in one go.",
    ],
  },
  {
    id: "debug-tools",
    title: "Debug tools",
    paragraphs: [
      "The wrench menu in the header opens the toolbox.",
    ],
    bullets: [
      {
        term: "Signature debugger",
        text: "recover the signer from a signature (full hex or v/r/s) plus the message or digest, and compare against an expected address — instantly explains invalid-signature reverts.",
      },
      {
        term: "Calldata decoder",
        text: "paste any calldata and it's decoded against every registered ABI into function name and arguments.",
      },
      {
        term: "Activity log",
        text: "a chronological record of every read, write, Play, auth and gas estimate with payloads, results and timings — exportable as JSON.",
      },
      {
        term: "Workspace",
        text: "export contracts, endpoints and auth config (token excluded) as a JSON file teammates can import; set a custom RPC URL per chain.",
      },
    ],
  },
  {
    id: "multi-wallet",
    title: "Multi-wallet",
    paragraphs: [
      "Enable Multi-wallet mode in the wallet popover to connect several browser wallets at once — sign in to the backend as the admin wallet, then switch the active wallet and execute contract writes as a test user, without disconnecting. Every installed wallet extension is discovered automatically.",
    ],
  },
  {
    id: "robust-testing",
    title: "Robust tests and generation",
    detailSlug: "robust-testing",
    paragraphs: [
      "A suite of green cases can still be worthless. It can pass because nothing was measured, cover only the statuses somebody remembered to document, and report failures nobody can act on. Run thresholds, drift detection, failure minimising, lifecycle sequences, and a spec lint attack each of those separately.",
      "Nothing here reports a pass because it could not take a measurement. An unmeasurable threshold, an endpoint that documents no responses, and a spec with nothing to check all say so rather than counting as success.",
    ],
    bullets: [
      {
        term: "Run thresholds",
        text: "p95, error rate, throughput, and a drift ceiling, gated once per backend and carried into CI with the project.",
      },
      {
        term: "Undocumented behaviour",
        text: "Flags any status, media type, or response field the spec never declared — the drift no schema assertion catches.",
      },
      {
        term: "Minimise failure",
        text: "Replays reduced requests until only the part that causes the failure is left, checking the same assertions still fail.",
      },
      {
        term: "Lifecycle sequences",
        text: "Generates create, read, update, and delete as one ordered run, with the delete in teardown so nothing leaks.",
      },
      {
        term: "Spec quality",
        text: "Scores the documentation everything else is generated from, including which checklist statuses each operation is missing.",
      },
    ],
    code: "pnpm dlx contract-tester-cli lint testing/ --min-score 80\npnpm dlx contract-tester-cli run testing/ --shrink",
  },
  {
    id: "api-contracts",
    title: "API contracts and breaking changes",
    detailSlug: "api-contracts",
    paragraphs: [
      "A schema says which shapes are legal. A contract says which shapes somebody relies on — and you can break the second without breaking the first. Testing → Contracts records who depends on this API, classifies every change by who it breaks, and answers the only question that matters before a deploy.",
      "Requests and responses break in opposite directions: tightening a request breaks callers, and loosening a response breaks them too. Every comparison here is judged by direction, because a tool that ignores it gets half of these exactly backwards.",
    ],
    bullets: [
      {
        term: "Consumer contracts",
        text: "record real traffic as shape — never values — and verify each consumer against the current API.",
      },
      {
        term: "Breaking-change detection",
        text: "diff two versions and classify each change as breaking or additive, with the operation and field named.",
      },
      {
        term: "Versions and deprecation",
        text: "the version bump follows from the diff, and removing an operation that was never deprecated is a policy violation.",
      },
      {
        term: "More formats",
        text: "AsyncAPI and Protobuf import as documented contracts; Arazzo workflows import and export.",
      },
    ],
    code: "pnpm dlx contract-tester-cli diff baseline/ testing/ --consumers consumers.json",
  },
  {
    id: "operations",
    title: "Operations",
    detailSlug: "operations",
    paragraphs: [
      "Everything else runs because somebody pressed a button. Testing → Operations is what runs when nobody is watching: suites on a timer, alerts that stay quiet enough to be believed, runners for networks this server cannot reach, and a record of every decision that needed permission.",
      "Two rules shape it. A monitor that cannot tell \"passing\" from \"not measured\" reports health it never observed, so a schedule that stops running shows as stale. And a target that does not identify itself as non-production is treated as production, because the cost of the two mistakes is not the same.",
    ],
    bullets: [
      {
        term: "Scheduled runs",
        text: "an external cron advances the clock; a schedule that stops being called shows as stale rather than staying green.",
      },
      {
        term: "Alerting",
        text: "waits for confirmation, deduplicates by which cases fail, and always announces recovery.",
      },
      {
        term: "Self-hosted runners",
        text: "poll for work from inside a private network — no inbound firewall rule, and the control plane never learns the target.",
      },
      {
        term: "Production approvals",
        text: "name one base URL and expire; unknown hosts are treated as production.",
      },
      {
        term: "Mock scenarios",
        text: "slow, error, rate-limited, empty, and stateful — explicit and reproducible, never random.",
      },
    ],
    code: "pnpm dlx contract-tester-cli agent --server https://your-app --token ctr_...",
  },
  {
    id: "specialised-testing",
    title: "Performance and security",
    detailSlug: "specialised-testing",
    paragraphs: [
      "Two more questions answered with the tests you already have. A performance profile repeats them under modest concurrency so latency comes from a distribution rather than one lucky request. Testing → Security reads your documentation and past runs for the OWASP API categories, compares the same suite run as each identity, and triages findings imported from contract scanners.",
      "One rule runs through both: never report a number or a clean result the evidence does not support. Below 100 samples the report says to read p95 as the slowest requests rather than as a percentile, and a security category with nothing to read is marked not assessed rather than clean.",
    ],
    bullets: [
      {
        term: "Performance profiles",
        text: "smoke, baseline, and sustained — the same assertions, so a fast wrong answer still counts as a failure.",
      },
      {
        term: "OWASP API checks",
        text: "passive only: authentication, data exposure, resource limits, SSRF-shaped inputs, misconfiguration, inventory.",
      },
      {
        term: "Authorisation matrix",
        text: "run the suite as each identity and assert the boundary; only unexpected access is treated as a vulnerability.",
      },
      {
        term: "Finding lifecycle",
        text: "import Slither or SARIF, keep triage across rescans, and require a reason before accepting a risk.",
      },
    ],
    code: "pnpm dlx contract-tester-cli run testing/ --perf baseline",
  },
  {
    id: "headless-testing",
    title: "Headless testing and CI",
    detailSlug: "headless-testing",
    paragraphs: [
      "Tests authored here can run outside the app. Export a backend's testing project from Testing → Project, commit it, and the same assertions run on every pull request — failing the build when the API breaks, without anyone opening this app.",
      "The same command also serves a mock API from your imported schemas, so a client can be built before the endpoint ships and a pull request can be gated without depending on a shared environment.",
    ],
    bullets: [
      {
        term: "Run in CI",
        text: "the Project dialog's third tab shows the exact commands, with your base-URL variable already filled in.",
      },
      {
        term: "Committed form",
        text: "unpack splits the export into one file per endpoint, test and suite so changes review like code.",
      },
      {
        term: "Mock server",
        text: "serves type-correct responses generated from your documented schemas, on loopback only.",
      },
    ],
    code: "pnpm dlx contract-tester-cli unpack project.json testing/\npnpm dlx contract-tester-cli run testing/\npnpm dlx contract-tester-cli mock testing/ --port 4010",
  },
  {
    id: "security-audits",
    title: "Security audits",
    detailSlug: "security-audits",
    paragraphs: [
      "The Audits area scans backend endpoints and deployed frontends for security weaknesses — broken authentication, permissive CORS, injection signals, leaked secrets, missing headers, exposed source maps and files — and grades the result A to F.",
      "Scans are non-destructive: mutating endpoints are only probed with OPTIONS, every scan needs an authorisation confirmation, and requests are capped. Reports compare against the previous scan and export as PDF, HTML, Markdown, CSV, JSON, SARIF or JUnit.",
    ],
  },
  {
    id: "automations",
    title: "Automations",
    detailSlug: "automations",
    paragraphs: [
      "Automations run security scans, frontend audits, uptime and latency checks, TLS expiry checks, header-drift watches and API test suites on a schedule or on every GitHub push, and notify Slack-compatible webhooks.",
    ],
  },
  {
    id: "reference",
    title: "Reference",
    detailSlug: "glossary",
    paragraphs: [
      "Three cross-cutting pages that are looked up rather than read: a glossary fixing every overloaded term to one meaning, every limit and failure code in one place, and the security and privacy model.",
      "The glossary exists because two words in this product mean genuinely different things in different places — \"contract\" means both a smart contract and an API agreement, and \"environment\" means three things. Each entry says what a term is, and where useful what it is not.",
    ],
    bullets: [
      { term: "Glossary", text: "one definition per domain term, including the ones that collide." },
      { term: "Limits and failure codes", text: "every cap, every exit code, and every AI failure with what to change." },
      { term: "Security and privacy", text: "what is stored, redacted, transmitted, and never collected — the page to hand a reviewer." },
    ],
  },
  {
    id: "deployment",
    title: "Deployment",
    paragraphs: [
      "The repo ships with a multi-stage Dockerfile and compose file. Run `docker compose up -d` and the app serves on port 3000 as a self-contained Next.js standalone build. No environment variables are required.",
    ],
    code: "docker compose up -d\n# or\ndocker build -t contract-tester . && docker run -p 3000:3000 contract-tester",
  },
];
