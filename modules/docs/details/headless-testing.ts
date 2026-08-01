import type { DocDetail } from "../detail-types";

export const headlessTestingDetail: DocDetail = {
  slug: "headless-testing",
  overviewSectionId: "headless-testing",
  title: "Headless testing and CI",
  description:
    "Run the tests you authored here from a terminal or a pull request, and serve a mock API from your imported schemas.",
  intro: [
    "Tests built in this app only run when someone opens it and presses Run. The command-line runner turns them into something a pull request can enforce: export the project, commit it, and every change is checked automatically.",
    "It is the same engine. The browser and the terminal share the assertion evaluator, the request materializer, and the run model, so a result never depends on where it ran.",
  ],
  sections: [
    {
      id: "getting-the-project",
      title: "Getting the project out",
      paragraphs: [
        "Open a backend under Testing and choose Project. The Export tab downloads a single JSON file containing endpoints, tests, suites, workflows, environments, and data tables.",
        "It deliberately excludes base URLs, auth tokens, secret values, runs, AI records, and request or response samples. That is what makes it safe to commit.",
      ],
      steps: [
        "Testing → choose a backend → Project → Export.",
        "Open the Run in CI tab for the exact commands, with your base-URL variable filled in.",
      ],
    },
    {
      id: "commit-form",
      title: "The committed form",
      paragraphs: [
        "A single manifest is one large JSON file, so a one-line assertion change looks like a whole-file diff and two people editing different endpoints conflict. Unpacking splits it into one file per entity.",
      ],
      code: [
        "pnpm dlx contract-tester-cli unpack payments-testing-project.json testing/",
        "",
        "testing/",
        "  project.json          metadata only",
        "  endpoints/<id>.json",
        "  tests/<id>.json",
        "  suites/<id>.json",
        "  workflows/<id>.json",
        "  environments/<id>.json",
        "  data-tables/<id>.json",
      ].join("\n"),
      note: "The runner is published as contract-tester-cli, so pnpm dlx fetches it on demand and nothing has to be installed or cloned. run and mock accept either form — a single file or an unpacked directory. Use pack to go back.",
    },
    {
      id: "running",
      title: "Running",
      paragraphs: [
        "The target and any secrets come from environment variables, never from the committed project. The Run in CI tab shows the exact variable name for your backend.",
      ],
      code: [
        "export CT_BASE_URL_BACKEND_BASE_URL=https://api.example.com",
        "pnpm dlx contract-tester-cli run testing/",
        "pnpm dlx contract-tester-cli run testing/ --suite smoke",
      ].join("\n"),
      items: [
        { term: "--suite <id>", text: "Run one suite instead of every enabled case." },
        { term: "--reporter <list>", text: "cli, json, junit, html, sarif — comma separated.", example: "--reporter cli,junit,sarif" },
        { term: "--out <dir>", text: "Where file reporters are written. Defaults to ./test-results." },
        { term: "--shard <i/n>", text: "Run part of the suite so several machines share the work. Order is preserved.", example: "--shard 2/3" },
        { term: "--changed <list>", text: "Narrow the run to the endpoints and tests whose files changed. Anything it cannot map safely runs the full set." },
        { term: "--timeout <ms>", text: "Per-case timeout. Defaults to 30000." },
        { term: "--no-stop-on-failure", text: "Keep going after the first failure." },
        { term: "--shrink", text: "Replay each failing request with parts removed and report the smallest one that still fails the same way." },
        { term: "--perf <preset>", text: "Repeat the suite under concurrency and report a latency distribution: smoke, baseline, or sustained." },
      ],
    },
    {
      id: "run-analysis",
      title: "What the run reports beyond pass and fail",
      paragraphs: [
        "Every run also evaluates the thresholds the project carries and compares each response against what the endpoint documents. Both appear under the case results, and a breached threshold fails the build exactly like a failed assertion.",
      ],
      items: [
        { term: "Run thresholds", text: "Authored in the app and carried in the project, so CI gates on the criteria the team agreed on rather than on flags a pipeline author passed." },
        { term: "Not measured", text: "A threshold with no sample reports that and never fails the build. A gate that passes because nothing was sampled is worse than no gate." },
        { term: "Undocumented behaviour", text: "Statuses, media types, and response fields the spec never declared. Endpoints documenting no responses are reported as unchecked, not clean." },
        { term: "Minimised failures", text: "Printed with --shrink: which parts were removed, the smallest failing request, and whether the replay budget ran out." },
      ],
      note: "Headless requests carry only what a committed project carries, so shrinking has less to remove in CI than it does in the app.",
    },
    {
      id: "spec-lint",
      title: "Linting the spec",
      paragraphs: [
        "Coverage cannot mean more than the documentation it was derived from, so the same pipeline can gate on spec quality. The lint sends no request and needs no base URL.",
      ],
      code: [
        "pnpm dlx contract-tester-cli lint testing/",
        "pnpm dlx contract-tester-cli lint testing/ --min-score 80",
        "pnpm dlx contract-tester-cli lint testing/ --fail-on-error",
      ].join("\n"),
      items: [
        { term: "--min-score <percent>", text: "Fails below this weighted score. A project with nothing checkable fails rather than passing by default." },
        { term: "--fail-on-error", text: "Fails on any error-level finding regardless of score — an untyped schema is not offset by good descriptions elsewhere." },
      ],
      note: "Descriptions and examples are not scored headlessly: a committed project excludes them by design, so failing on them would report a gap nobody can fix.",
    },
    {
      id: "contract-tests",
      title: "Contract tests in CI",
      paragraphs: [
        "A project carries its contracts, contract test cases, and contract suites alongside the HTTP ones, so an ABI-driven suite runs headlessly through the same command and reports into the same run model.",
        "Only contracts that actually have tests are exported — an untested contract's address and ABI never enter a committed file for no reason.",
      ],
      code: [
        "export CT_RPC_URL_CONTRACT_RPC_URL=https://your-node.example.com",
        "pnpm dlx contract-tester-cli run testing/",
      ].join("\n"),
      items: [
        { term: "RPC endpoint", text: "Supplied by CT_RPC_URL_CONTRACT_RPC_URL. The URL often carries an API key, so like a base URL it is an environment value and never travels in the project." },
        { term: "Reads and simulations", text: "Run exactly as they do in the browser, including invariants between steps." },
        { term: "Writes", text: "Always skipped headlessly. Signing needs a wallet and the runner has none, so a write case reports why it was skipped rather than failing or appearing to pass." },
        { term: "Unknown chain", text: "A contract on a chain the runner does not know is reported by name, not quietly ignored." },
      ],
      note: "A project with only contract tests does not need a backend base URL — the run plans contracts first and skips the HTTP configuration check.",
    },
    {
      id: "workflows-headless",
      title: "Workflows in CI",
      paragraphs: [
        "A workflow runs headlessly with the same engine the app uses, including hybrid workflows that mix HTTP steps, contract steps, and bounded polls in one ordered run and one report.",
      ],
      code: [
        "pnpm dlx contract-tester-cli run testing/ --workflows",
        "pnpm dlx contract-tester-cli run testing/ --workflow checkout-flow",
      ].join("\n"),
      items: [
        { term: "--workflows", text: "Runs every enabled workflow in the project." },
        { term: "--workflow <id>", text: "Runs one workflow. An unknown id is reported rather than passing silently." },
        { term: "Contract steps", text: "Read and simulate exactly as in the browser. A write step is skipped with its reason: signing needs a wallet the runner does not have." },
        { term: "Poll steps", text: "Retry within their own budget, so a backend that indexes an event asynchronously does not need a sleep." },
      ],
      note: "A hybrid workflow needs both CT_BASE_URL_<REF> for the backend and CT_RPC_URL_<REF> for the contracts it touches.",
    },
    {
      id: "quarantine-gate",
      title: "Quarantine in CI",
      paragraphs: [
        "Quarantined cases travel with the exported project, so the pipeline excludes exactly the cases the app does. A gate that disagreed with the dashboard would be worse than no gate at all.",
        "A quarantined case still runs and still appears in the report — it simply does not decide the exit code. The run states how many failures were excluded, so a green exit never hides a failure silently.",
      ],
      note: "Any failure outside the quarantine list still exits 1.",
    },
    {
      id: "exit-codes",
      title: "Exit codes",
      items: [
        { term: "0", text: "Every assertion passed." },
        { term: "1", text: "At least one case failed or errored. This is what fails a build." },
        { term: "2", text: "The run could not start — bad arguments, an invalid project, or missing configuration. Nothing was sent." },
      ],
      note: "A missing environment variable is reported by name before any request is made, so a misconfigured pipeline never reports a false pass.",
    },
    {
      id: "mock-in-app",
      title: "Mock without installing anything",
      paragraphs: [
        "Testing → choose a backend → Project → Mock. The app itself answers on a URL of the form /api/mock/<backendId>, using the response schemas already stored for that backend. Nothing to install and nothing to start.",
        "Because it reads live endpoint definitions rather than an exported file, importing a spec or editing a response schema takes effect immediately. Send a request from the panel to see a real response without leaving the page.",
      ],
      items: [
        { term: "Access", text: "Session-scoped — the caller must be signed in to the team that owns the backend. Cross-origin calls from another app will need to send credentials." },
        { term: "Live definitions", text: "No export step. What the backend documents now is what the mock serves now." },
        { term: "Same behaviour", text: "Identical routing, status selection, and generation rules as the command-line mock." },
      ],
      note: "An unauthenticated share link for teammates without an account is not available yet.",
    },
    {
      id: "mock-server",
      title: "Mock from the command line",
      paragraphs: [
        "The same mock, served locally from an exported project. Use this when a pipeline or a teammate's machine needs it without reaching the app.",
        "Responses are type-correct rather than realistic. The portable format excludes value-bearing evidence such as examples and defaults, so the mock synthesizes values that match the declared types and constraints. They are stable — the same project always produces the same values.",
      ],
      code: [
        "pnpm dlx contract-tester-cli mock testing/ --port 4010",
        "",
        "curl http://127.0.0.1:4010/posts/1",
        "curl 'http://127.0.0.1:4010/posts/1?__status=404'   # pick a documented status",
      ].join("\n"),
      items: [
        { term: "Path matching", text: "Templated paths are supported, and the more literal route wins — /users/me beats /users/{id}." },
        { term: "Status selection", text: "A documented 2xx is served by default. __status picks another documented one; an undocumented status returns 409 rather than being invented." },
        { term: "405", text: "Returned with an accurate Allow header when the path exists but the method is not documented." },
        { term: "Binding", text: "Loopback only. The mock is for your machine and your pipeline, not a network." },
      ],
    },
    {
      id: "pull-requests",
      title: "In a pull request",
      paragraphs: [
        "The recommended shape runs the full suite against the mock on every pull request, and a smoke suite against the real deployment before release. Gating on the mock keeps a merge decision independent of whether a shared environment happens to be healthy.",
        "SARIF output appears in the code-scanning view, and failures are annotated inline on the diff.",
      ],
      code: [
        "pnpm dlx contract-tester-cli mock testing/ --port 4010 &",
        "export CT_BASE_URL_BACKEND_BASE_URL=http://127.0.0.1:4010",
        "pnpm dlx contract-tester-cli run testing/ --reporter cli,junit,sarif --out test-results",
      ].join("\n"),
      note: "A ready-made GitHub Actions workflow lives at .github/workflows/api-tests.yml in the repository.",
    },
    {
      id: "http-trigger",
      title: "Triggering over HTTP",
      paragraphs: [
        "A pipeline that cannot install the binary can post a project to the control API instead. The server runs it with the same engine and returns the result.",
        "The target and secrets come from the server's own environment. A caller supplies the project and never credentials — a request carrying its own base URL is rejected.",
      ],
      code: [
        "POST /api/testing/runs",
        "{ \"manifest\": { ... }, \"suiteId\": \"smoke\" }",
      ].join("\n"),
      note: "Runs are synchronous and bounded; there is no queue yet, so the caller waits for the result.",
    },
  ],
};
