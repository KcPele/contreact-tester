import type { DocDetail } from "../detail-types";

export const TEST_GENERATION_DETAIL: DocDetail = {
  slug: "test-generation",
  overviewSectionId: "test-generation",
  title: "Generate comprehensive test cases",
  description: "Turn endpoint contracts into deterministic baseline, authentication, required-input, boundary, and schema test cases.",
  intro: [
    "The generator reads endpoint contract evidence and produces editable cases; it does not call the endpoint. Generation is deterministic for the same endpoint, options, and replay seed.",
  ],
  sections: [
    {
      id: "categories",
      title: "Choose coverage categories",
      items: [
        { term: "Baseline", text: "Documented success status, content type, response schema, latency, payload budget, and protection against unexpected 5xx responses." },
        { term: "Authentication", text: "Runs the request without backend authentication when the endpoint is known to use it." },
        { term: "Required inputs", text: "Removes one required path, query, header, cookie, or body value at a time." },
        { term: "Valid boundaries", text: "Uses documented minimum, maximum, length, enum, format, array, object, and composition evidence at valid edges." },
        { term: "Invalid boundaries", text: "Creates one controlled violation at a time and checks configured rejection statuses." },
      ],
    },
    {
      id: "options",
      title: "Configure a generation run",
      items: [
        { term: "Replay seed", text: "Makes generated examples reproducible. Keep the seed when comparing contract revisions." },
        { term: "Case limit", text: "Caps output after deterministic ordering. Skipped candidates remain visible in the preview." },
        { term: "Accepted 4xx statuses", text: "Defines which documented client-error outcomes count as expected rejection for invalid input." },
        { term: "Latency budget", text: "Adds response-time assertions to supported baseline cases." },
        { term: "Payload budget", text: "Adds exact raw-response byte limits." },
      ],
    },
    {
      id: "preview-save",
      title: "Preview and save",
      steps: [
        "Open Testing → Tests and choose Generate beside an endpoint.",
        "Select categories and configure seed, case count, rejection statuses, and budgets.",
        "Review each candidate's request variant, mutation target, expected behavior, and assertions.",
        "Inspect skips for missing schema evidence, unsafe fields, impossible constraints, recursive schemas, or budget limits.",
        "Save the selected cases. Structurally mutated cases remain disabled until you review and enable them.",
      ],
    },
    {
      id: "idempotency",
      title: "Regenerate after contract changes",
      paragraphs: [
        "Generated cases use stable identities. Repeating the same plan updates untouched generated definitions rather than adding duplicates. Manual edits remain distinguishable, so review conflicts instead of assuming regeneration should overwrite endpoint-specific policy.",
      ],
      note: "Generation proposes deterministic cases from available evidence. Missing documentation is reported as a skip; it is never replaced with invented requirements.",
    },
  ],
};

export const SUITES_WORKFLOWS_DETAIL: DocDetail = {
  slug: "suites-and-workflows",
  overviewSectionId: "suites-workflows",
  title: "Suites, environments, data, and workflows",
  description: "Organize ordered API checks, parameterize them safely, and connect setup, test, extraction, and teardown steps.",
  intro: [
    "Suites group reusable cases for bulk execution. Workflows add step ordering, conditions, response extraction, runtime variables, retries, data rows, and teardown behavior when requests depend on one another.",
  ],
  sections: [
    {
      id: "suites",
      title: "Build a suite",
      steps: [
        "Create a suite with a name and purpose.",
        "Add existing cases and order them deliberately.",
        "Enable stop on failure when later cases should not run after an earlier failure.",
        "Review that every included case is enabled and belongs to the same backend.",
        "Run the suite and inspect skipped outcomes when stop on failure is triggered.",
      ],
    },
    {
      id: "environments",
      title: "Use environments and secrets",
      items: [
        { term: "{{env.name}}", text: "Resolves a public environment value stored with the testing configuration." },
        { term: "{{secret.name}}", text: "Resolves a runtime secret reference. The value is not persisted in portable definitions or report evidence." },
        { term: "Active environment", text: "Select one environment for the backend before running cases that reference environment values." },
        { term: "Missing values", text: "Fail as configuration errors instead of silently substituting empty text." },
      ],
    },
    {
      id: "data-tables",
      title: "Run data-driven cases",
      paragraphs: [
        "Import or author a CSV table, enable the rows to execute, and reference columns with {{data.column}}. Each enabled row creates a distinct iteration while reusing the same case or workflow definition.",
      ],
      steps: [
        "Use stable column names and avoid credentials in CSV data.",
        "Disable header, seed, or destructive rows that should not execute.",
        "Reference columns in request values or workflow conditions.",
        "Inspect row and iteration identifiers in the report when one dataset fails.",
      ],
    },
    {
      id: "workflows",
      title: "Connect workflow steps",
      items: [
        { term: "Setup", text: "Creates prerequisites such as a session or resource." },
        { term: "Test", text: "Evaluates the behavior under test with deterministic assertions." },
        { term: "Extraction", text: "Captures a status, header, or body path into a typed runtime variable for later steps." },
        { term: "Conditions", text: "Run or skip a step from bounded runtime evidence instead of arbitrary code." },
        { term: "Retry", text: "Retries conservative transient failures such as 429 or 503; assertion failures are not retried by default." },
        { term: "Teardown", text: "Removes created state. Teardown explicitly marked safe after cancellation can still run." },
      ],
      note: "Avoid broad cleanup calls. Make teardown idempotent and scope it to identifiers extracted by the same workflow run.",
    },
  ],
};

export const RUNNING_TESTS_DETAIL: DocDetail = {
  slug: "running-tests",
  overviewSectionId: "running-tests",
  title: "Run automated tests",
  description: "Execute cases, endpoints, suites, and workflows while preserving deterministic outcomes and bounded evidence.",
  intro: [
    "The runner materializes a request from the endpoint, active backend authentication, environment, data row, request variant, and mutation plan. Assertions run only after a valid response is received.",
  ],
  sections: [
    {
      id: "scope",
      title: "Choose execution scope",
      items: [
        { term: "Single case", text: "Best for authoring and targeted regression checks." },
        { term: "Endpoint", text: "Runs every enabled case attached to one endpoint." },
        { term: "Suite", text: "Runs its ordered enabled cases and respects stop-on-failure." },
        { term: "Workflow", text: "Runs ordered steps, conditions, iterations, extraction, and teardown." },
        { term: "Backend", text: "Runs all enabled tests for a broad verification pass." },
      ],
    },
    {
      id: "before-run",
      title: "Pre-run checklist",
      steps: [
        "Confirm the backend base URL points to the intended environment.",
        "Sign in or refresh authentication when cases require it.",
        "Select the correct environment and data table.",
        "Review enabled state-changing cases and workflow teardown.",
        "Confirm timeout, retry, latency, and payload policies are appropriate for the target environment.",
      ],
    },
    {
      id: "outcomes",
      title: "Understand outcomes",
      items: [
        { term: "Passed", text: "The request completed and every enabled assertion passed. An expected 4xx response can pass." },
        { term: "Failed", text: "The request completed, but at least one assertion did not match." },
        { term: "Error", text: "Transport, timeout, cancellation, configuration, or extraction failed outside assertion evaluation." },
        { term: "Skipped", text: "The case was disabled, a condition was false, or stop-on-failure prevented execution." },
      ],
    },
    {
      id: "cancellation-retries",
      title: "Cancellation and retries",
      paragraphs: [
        "Cancellation stops new ordinary work as soon as practical and records what completed. A safe teardown step may continue after cancellation. Retries remain bounded and are intended for transient transport or service-availability signals, not for making a failing assertion eventually appear green.",
      ],
    },
  ],
};

export const REPORTS_QUALITY_DETAIL: DocDetail = {
  slug: "reports-and-quality",
  overviewSectionId: "reports-quality",
  title: "Reports, evidence, and quality analytics",
  description: "Investigate assertion outcomes, compare regressions, export CI artifacts, and measure API coverage and reliability.",
  intro: [
    "Every completed run creates immutable, bounded, redacted evidence. Reports separate request execution errors from deterministic assertion failures so backend teams can triage the correct layer.",
  ],
  sections: [
    {
      id: "report-detail",
      title: "Inspect a report",
      items: [
        { term: "Summary", text: "Counts passed, failed, errored, and skipped results with total duration." },
        { term: "Resolved request", text: "Shows bounded method, URL, non-sensitive headers, and body after safe materialization." },
        { term: "Response", text: "Shows status, headers, redacted body, raw body bytes when available, and duration." },
        { term: "Assertions", text: "Shows normalized expected value, actual value, pass state, and readable message for every enabled rule." },
        { term: "Attempts and steps", text: "Preserves retry, workflow phase, data-row iteration, extraction, and skip evidence." },
      ],
    },
    {
      id: "rerun-export",
      title: "Reproduce and export",
      steps: [
        "Rerun one failed case for a focused verification or rerun the report scope after a fix.",
        "Copy the shell-safe redacted cURL command when another engineer needs to reproduce the request outside the app.",
        "Export JSON for machine processing, JUnit XML for CI, or self-contained HTML for a human review artifact.",
        "Treat exports as redacted evidence, but still review them before sharing outside the team.",
      ],
    },
    {
      id: "quality",
      title: "Use quality analytics",
      items: [
        { term: "Trends", text: "Track pass and failure behavior over stored runs." },
        { term: "Latency", text: "Compare p50 and p95 duration rather than relying on one request." },
        { term: "Regressions and fixes", text: "Compare latest outcomes with prior evidence to find newly failing or newly passing cases." },
        { term: "Flakiness", text: "Uses repeated mixed outcomes and confidence evidence; it does not label a test flaky from one failure." },
        { term: "Coverage", text: "Measures operations, documented statuses, negative behavior, assertions, and live execution evidence." },
      ],
    },
    {
      id: "change-first",
      title: "Read the quality report",
      paragraphs: [
        "The report leads with what changed rather than a flat pass/fail table, because a table of green rows answers none of the questions worth opening a report for. The order follows those questions: is the API healthy, what regressed, what is flaky, what is untested, and what did it cost.",
        "A measurement that does not exist yet is shown as a dash, never as zero. \"Not measured\" and \"measured zero\" mean opposite things, and a dashboard that collapses them starts lying quietly.",
      ],
      items: [
        { term: "Pass rate", text: "Across the retained run history, graded against bands rather than shown raw." },
        { term: "New regressions", text: "Cases that passed in the previous run and fail now. Needs two runs before it can say anything." },
        { term: "Quarantined", text: "How many tests are excluded from the gate, and how many have gone stale." },
        { term: "Coverage", text: "Both tiers — functional, and the mean of the seven production-grade dimensions." },
        { term: "Latest run time", text: "Wall-clock cost of the most recent run, with p95 for context." },
      ],
    },
    {
      id: "coverage-taxonomy",
      title: "Coverage by dimension",
      paragraphs: [
        "A single coverage percentage says an endpoint was called, not that anything meaningful was checked. Coverage is therefore split in two: functional coverage asks whether an endpoint is exercised at all, and production-grade coverage decomposes into seven dimensions scored independently.",
        "The point is the gap list. An endpoint at full functional coverage with no auth dimension is named work, not a rounding error.",
      ],
      items: [
        { term: "Schema", text: "A response body schema or a body-path type is asserted." },
        { term: "Headers", text: "A header, content type, or cookie is asserted." },
        { term: "Auth", text: "A without-auth case asserts a 401 or 403. A without-auth case expecting success proves nothing and is not credited." },
        { term: "Routing", text: "The status of a request reaching the endpoint is asserted." },
        { term: "Performance", text: "A response-time or payload-size budget is asserted." },
        { term: "Data integrity", text: "A value is asserted, not merely its presence. Existence alone is not integrity." },
        { term: "Error body", text: "The body of a documented failure is asserted — credited only on a negative case." },
      ],
      note: "Production-grade coverage is the mean of the seven dimensions, so one strong dimension cannot mask six absent ones.",
    },
    {
      id: "quarantine",
      title: "Quarantine a flaky test",
      paragraphs: [
        "A test that fails intermittently either blocks every merge or gets deleted, and both outcomes lose the signal. Quarantine is the third option: the test keeps running and stays visible, but stops deciding the gate until someone says it is fixed.",
        "Two rules keep this from becoming a place failures go to be forgotten. Exit is always an explicit action, never a timeout. And quarantine age is tracked, so an entry that nobody has revisited is marked stale.",
      ],
      steps: [
        "Open Runs → Quality and find the test in the flaky list.",
        "Quarantine it. The reason is recorded with a timestamp.",
        "When recent history shows it steady again, the entry is marked ready to release — releasing is still your decision.",
      ],
      note: "A quarantined failure is still counted and shown. It simply does not fail the gate, so a report never claims a clean run when something actually failed.",
    },
    {
      id: "share-report",
      title: "Share a report",
      paragraphs: [
        "The HTML export is a single self-contained file: no script, no font, and no stylesheet fetched from anywhere. It opens fully on a machine with no network, which is the point — reports travel as email attachments.",
        "Failing cases are expanded on open and passing ones stay collapsed, and every failed assertion shows expected and actual side by side rather than buried in a sentence.",
      ],
    },
    {
      id: "notifications",
      title: "Notify a chat channel",
      paragraphs: [
        "The headless runner can post a run summary to a Slack or Teams webhook. It is deliberately quiet by default: a bot that posts on every green run gets muted, and then it is not there for the run that matters.",
      ],
      code: [
        "contract-tester run testing/ \\",
        "  --notify https://hooks.example.com/... \\",
        "  --notify-on on-failure",
      ].join("\n"),
      items: [
        { term: "on-failure", text: "The default. Posts only when a run has failures." },
        { term: "always", text: "Posts every run, for a channel that wants a heartbeat." },
      ],
      note: "A webhook must use https, and a webhook failure never changes the exit code — a chat outage is not a test result.",
    },
    {
      id: "baseline",
      title: "Accept a baseline",
      paragraphs: [
        "Approving a run stores an immutable snapshot of it, not just a reference. That is what makes it a baseline — comparison must not quietly change because history was pruned or a run was re-recorded.",
        "An approved baseline also pins its run against retention. Retention would otherwise be free to evict the very run a baseline depends on, leaving the baseline pointing at nothing and breaking comparison without saying so.",
      ],
      items: [
        { term: "Who and why", text: "Approval records the approver, the timestamp, and an optional reason." },
        { term: "Superseding", text: "Approving a newer run records which baseline it replaced, so the chain is not lost." },
        { term: "Revoking", text: "Removes the baseline and unpins its run, which becomes eligible for retention again." },
      ],
    },
    {
      id: "retention",
      title: "Manage report history",
      paragraphs: [
        "History is bounded because a browser store is not an archive. Retention is configurable per backend and applied per backend, so a busy backend cannot flush a quiet one's history.",
        "Reports remain immutable until deleted. Delete one obsolete report or clear history with confirmation. Export required audit evidence before removal because deleted local reports cannot be reconstructed from the test definition alone.",
      ],
      items: [
        { term: "Keep runs per backend", text: "Between 5 and 500. The default is 50." },
        { term: "Discard after (days)", text: "0 keeps runs regardless of age." },
        { term: "Pinned runs", text: "A run backing an approved baseline is never evicted, by count or by age." },
      ],
    },
  ],
};
