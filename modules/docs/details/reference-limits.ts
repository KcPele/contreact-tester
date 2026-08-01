import type { DocDetail } from "../detail-types";

export const LIMITS_DETAIL: DocDetail = {
  slug: "limits-and-errors",
  overviewSectionId: "reference",
  title: "Limits, defaults, and failure codes",
  description:
    "Every cap in one table, and every failure this product can emit with what it actually means.",
  intro: [
    "Two references that answer the same underlying question — why did this stop? — from opposite directions. The first says what the ceilings are before you hit one; the second says what a message means once you have.",
    "Every limit here is deliberate. Where the reason is not obvious from the number, it is stated, because a cap nobody understands is a cap somebody works around.",
  ],
  sections: [
    {
      id: "run-limits",
      title: "Running",
      table: {
        columns: ["Limit", "Value", "Why"],
        rows: [
          ["Per-case timeout", "30s default, 1s–600s", "A hung request should fail the case, not the run."],
          ["Retry attempts", "2, on 429 and 503", "Transient upstream errors, not assertion failures."],
          ["Retained runs (browser)", "5–500 per backend", "Configurable. A baseline's run is pinned against eviction."],
          ["Retained runs (server)", "50 per backend", "Enough recent history for analysis; not an archive."],
          ["Shrink budget", "30 replays", "Minimising must never cost more than the run it explains."],
          ["Evidence body", "bounded and redacted", "Reports travel. Secret values are replaced before storage, not before display."],
        ],
      },
    },
    {
      id: "performance-limits",
      title: "Performance profiles",
      table: {
        columns: ["Limit", "Value", "Why"],
        rows: [
          ["Concurrency", "20", "This is not a load generator. Honest numbers from twenty beat dishonest ones from a thousand."],
          ["Iterations", "500", "Same reason."],
          ["Duration", "300s", "A hard stop; whatever it cut short is counted and reported."],
          ["Ramp", "0–60s", "Starting every user at once measures a thundering herd, not steady state."],
          ["Meaningful tail", "100 samples", "Below this, p95 and p99 are the slowest requests wearing a label."],
        ],
      },
    },
    {
      id: "ai-limits",
      title: "AI",
      table: {
        columns: ["Limit", "Value", "Why"],
        rows: [
          ["Draft cases per request", "10", "A review queue longer than this stops being reviewed."],
          ["Assertions per draft", "10", ""],
          ["Draft spend", "$1 per request", "Server policy. A crafted request cannot widen it."],
          ["Draft timeout", "60s", ""],
          ["Agent model calls", "6", "Bounded so an agent cannot loop at your expense."],
          ["Agent tool turns", "10", ""],
          ["Agent test requests", "8", ""],
          ["Agent wall clock", "90s", ""],
          ["Approval lifetime", "5 minutes", "Long enough to confirm, short enough not to become permanent."],
        ],
      },
      note: "Model, routing, and privacy are server policy, set with AI_DEFAULT_MODEL. They are deliberately not exposed in the UI.",
    },
    {
      id: "size-limits",
      title: "Sizes",
      table: {
        columns: ["Limit", "Value"],
        rows: [
          ["Imported spec", "5 MB (OpenAPI, AsyncAPI) · 2 MB (Protobuf, GraphQL)"],
          ["Project manifest", "5 MiB"],
          ["Control-run request", "2 MB"],
          ["Mock request body", "1 MiB"],
          ["Schema depth / nodes", "24 levels · 5,000 nodes"],
          ["Recorded traffic", "200 operations per backend"],
          ["Imported findings", "500 per backend"],
        ],
      },
    },
    {
      id: "exit-codes",
      title: "CLI exit codes",
      table: {
        columns: ["Code", "Means"],
        rows: [
          ["0", "Everything asked for passed."],
          ["1", "A case failed, a threshold was breached, a consumer would break, or a lint gate failed. This fails a build."],
          ["2", "The command could not start — bad arguments, an invalid project, or missing configuration. Nothing was sent."],
        ],
      },
      note: "A missing environment variable is reported by name before any request is made, so a misconfigured pipeline never reports a false pass.",
    },
    {
      id: "ai-errors",
      title: "AI failure codes",
      paragraphs: [
        "Each failure carries a category and a closed-vocabulary reason. The reason is the part that says what to change; provider text is never forwarded, because it can name internal endpoints or echo prompt content.",
      ],
      table: {
        columns: ["Code", "Means", "Usual fix"],
        rows: [
          ["configuration_error", "AI is not configured on the server.", "Set OPENROUTER_API_KEY and restart."],
          ["model_unavailable", "The model does not exist, or cannot do what the task needs.", "Read the reason: structured_output_required and model_not_listed need different fixes."],
          ["policy_blocked", "Blocked by our own contract validation or by provider privacy routing.", "Check the reason; this code covers both."],
          ["budget_exceeded", "The request would exceed its token or spend budget.", "Reduce scope, or raise the server limit."],
          ["invalid_output", "The model returned something that failed schema or scope validation.", "Usually a weaker model. Retry or change AI_DEFAULT_MODEL."],
          ["rate_limited", "Upstream rate limit.", "Retry after the interval reported."],
          ["approval_required", "A state-changing agent action is waiting for a human.", "Approve and resume."],
          ["timed_out / cancelled", "The deadline passed, or the caller stopped it.", ""],
          ["provider_error / network_error", "Upstream failed or was unreachable.", ""],
        ],
      },
      note: "structured_output_required is the most common setup failure. A model without strict structured-output support cannot be used here at all.",
    },
    {
      id: "reasons",
      title: "AI reasons",
      table: {
        columns: ["Reason", "Means"],
        rows: [
          ["structured_output_required", "No endpoint for that model supports strict structured output."],
          ["tools_required", "The model cannot call tools, which agent runs need."],
          ["model_not_listed", "Not in the provider catalogue — usually a typo or a retired id."],
          ["context_too_small / output_too_small", "The model cannot hold this prompt plus its reserved output."],
          ["price_too_high / pricing_unknown", "Outside the configured spend ceiling, or the provider reported no price."],
          ["provider_privacy_policy", "No endpoint satisfies zero data retention. No free endpoint currently does."],
          ["provider_credit_exhausted", "The provider account is out of credit — not this request's budget."],
          ["request_budget_exceeded", "This request's own budget, checked before sending."],
          ["output_schema_rejected", "Output did not match the schema, or cited something never supplied."],
        ],
      },
    },
  ],
};
