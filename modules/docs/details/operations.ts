import type { DocDetail } from "../detail-types";

export const OPERATIONS_DETAIL: DocDetail = {
  slug: "operations",
  overviewSectionId: "operations",
  title: "Operations: schedules, alerts, runners, and approvals",
  description:
    "Run suites on a timer, alert without becoming noise, reach private networks, gate production, and keep a record of who was allowed to do what.",
  intro: [
    "Everything so far runs because somebody pressed a button. This is what runs when nobody is watching — and the difference is not the execution, it is the accountability around it.",
    "Two rules shape the whole area. A monitor that cannot tell \"passing\" from \"not measured\" reports health it never observed. And an alert that fires on every run of a broken endpoint trains people to ignore it, so it is not there for the outage that matters.",
  ],
  sections: [
    {
      id: "schedules",
      title: "Suites on a timer",
      paragraphs: [
        "Testing → Operations. A schedule names a suite and an interval, and the run is executed with the same engine everything else uses.",
        "A serverless app has no long-lived timer, so something external advances the clock: a platform cron or a CI job calling the tick endpoint. That is deliberate rather than a limitation — a scheduler that silently stops in production is worse than one that visibly needs a caller.",
      ],
      code: [
        "curl -XPOST -H \"authorization: Bearer $SCHEDULER_TOKEN\" \\",
        "  https://your-app/api/testing/schedules/tick",
      ].join("\n"),
      items: [
        { term: "Stale, not passing", text: "A schedule that stopped being called keeps its last green result forever. It is reported as stale, and excluded from uptime — an uptime figure that includes unmeasured schedules is worse than no figure." },
        { term: "Bounded ticks", text: "A tick that fired fifty backlogged suites would take longer than the next interval and never catch up. The most overdue run first, and the batch is capped." },
        { term: "Failure still advances the clock", text: "A permanently failing schedule would otherwise fire on every tick." },
      ],
      note: "Without SCHEDULER_TOKEN set, the tick endpoint refuses outright rather than running unauthenticated.",
    },
    {
      id: "alerting",
      title: "Alerting is mostly about not sending",
      paragraphs: [
        "The failure mode of alerting is volume, not silence. So the interesting decisions are all refusals: wait for confirmation, stay quiet while a problem is unchanged, and always close the incident.",
      ],
      items: [
        { term: "Two failures before the first alert", text: "A single failure is as likely to be a network blip as an outage, and paging on blips is how a monitor loses its audience." },
        { term: "Deduplicated by what is failing", text: "Two runs failing the same three cases are one incident. A fourth case joining is new information and re-alerts immediately." },
        { term: "A repeat window", text: "An unchanged problem is re-announced on a schedule rather than every run." },
        { term: "Recovery is always sent", text: "An unclosed incident is the other way a monitor loses trust." },
      ],
    },
    {
      id: "production",
      title: "Production is the default assumption",
      paragraphs: [
        "Before a run is sent, its target is classified by URL — because the URL decides where traffic lands, and a label saying \"staging\" on a production host protects nobody.",
        "A host that identifies itself as development or staging is taken at its word. A host that says nothing is treated as production. The asymmetry is deliberate: the cost of the two mistakes is not the same.",
      ],
      items: [
        { term: "Approvals name one target", text: "An approval covers a single base URL. One for staging can never authorise a production run." },
        { term: "Approvals expire", text: "A blanket, non-expiring yes is indistinguishable from having no gate." },
        { term: "Admin only", text: "Members author and run against non-production targets; approving production is a separate verb." },
      ],
    },
    {
      id: "runners",
      title: "Runners for private networks",
      paragraphs: [
        "When the API lives inside a VPC, this server cannot reach it. So the direction is inverted: a runner you host polls for work, executes it where the API is reachable, and reports back. Nothing listens on the private side, so there is no inbound firewall rule to argue for.",
        "The job carries a project, never a target. The base URL and secrets come from the runner's own environment, so the control plane never learns the private address it is being tested against.",
      ],
      code: [
        "export CT_BASE_URL_BACKEND_BASE_URL=https://internal.example.com",
        "pnpm dlx contract-tester-cli agent \\",
        "  --server https://your-app --token ctr_...",
      ].join("\n"),
      items: [
        { term: "A claim is a lease", text: "A runner that dies mid-job would otherwise strand it forever. An expired claim becomes claimable again and the work is retried." },
        { term: "Tokens are shown once", text: "Only the hash is stored, so a lost token is replaced rather than recovered." },
        { term: "Results join everything else", text: "A run from a private network is recorded, reported, and analysable exactly like one from here." },
      ],
    },
    {
      id: "virtualisation",
      title: "Mocks that misbehave on purpose",
      paragraphs: [
        "A mock that always returns the documented happy path only proves a client works when nothing goes wrong, which is the case nobody needs help with. Scenarios make the awkward cases reproducible.",
        "Everything is explicit and deterministic. A mock that randomly failed 5% of requests would make a red build impossible to reproduce, so failure is selected rather than sampled.",
      ],
      code: [
        "pnpm dlx contract-tester-cli mock testing/ --scenario slow",
        "pnpm dlx contract-tester-cli mock testing/ --scenario rate-limited",
        "pnpm dlx contract-tester-cli mock testing/ --stateful",
      ].join("\n"),
      items: [
        { term: "slow", text: "A fixed delay, so a timeout path can be tested." },
        { term: "error / unavailable", text: "Injected 500 or 503, both with the headers a client's retry logic actually reads." },
        { term: "rate-limited", text: "429 with a retry-after. Without one the scenario tests nothing useful." },
        { term: "empty", text: "An empty collection — the case that breaks list rendering." },
        { term: "--stateful", text: "Writes are remembered, so create-then-read works. That sequence exposes most client bugs and a stateless mock cannot express it at all." },
      ],
    },
    {
      id: "credentials",
      title: "One vault surface, including mTLS",
      paragraphs: [
        "Tokens, API keys, RPC URLs, base URLs, and now client certificates all resolve the same way: an alias in the project, the value in the environment. Each had its own convention before, which is how a value ends up committed — the rule for one of them was slightly different and nobody noticed.",
        "Mutual TLS is opt-in by presence: set the certificate variables and the headless runner presents them; leave them unset and nothing changes.",
      ],
      items: [
        { term: "Prefixed by kind", text: "CT_SECRET_, CT_BASE_URL_, CT_RPC_URL_, CT_TLS_CERT_ — so one alias cannot be resolved as the wrong sort of thing." },
        { term: "PEM is checked early", text: "Malformed certificate material fails deep inside the TLS stack with an opaque error, so its shape is verified where it can still be named." },
        { term: "Verification stays on", text: "Certificate checking is disabled only when explicitly asked. A permissive default would make mTLS decoration." },
      ],
    },
    {
      id: "audit",
      title: "The audit trail",
      paragraphs: [
        "Kept apart from the activity log on purpose. The activity log is a convenience feed written by the client and trimmed; an audit event is written only by the server and never deleted by the app.",
        "Refusals are recorded alongside successes, and are the more useful half: a repeated denial is either a permission somebody needs or somebody probing, and neither is visible in a log of successes.",
      ],
      note: "An audit write never fails the operation it describes. A store that can block a deploy becomes a reason to switch auditing off.",
    },
  ],
};
