import type { DocDetail } from "../detail-types";

export const ROBUST_TESTING_DETAIL: DocDetail = {
  slug: "robust-testing",
  overviewSectionId: "robust-testing",
  title: "Making tests and generation robust",
  description:
    "Gate on the whole run, catch behaviour the spec never documented, minimise failures to a reproduction, sequence a resource's lifecycle, and score the spec that everything else is derived from.",
  intro: [
    "A suite of green cases can still be worthless: it can pass because nothing was measured, cover only the statuses somebody remembered to document, and report failures nobody can act on. These features attack each of those separately.",
    "They share one rule. Nothing here reports a pass because it could not take a measurement — an unmeasurable threshold, an endpoint that documents nothing, and a spec with nothing to check all say so instead of quietly counting as success.",
  ],
  sections: [
    {
      id: "run-thresholds",
      title: "Thresholds over the whole run",
      paragraphs: [
        "A per-case latency assertion answers \"was this request fast\", which one slow outlier fails and one fast outlier hides. A gate wants the run-level answer, so thresholds are authored once per backend under Runs → Quality and evaluated after the run finishes.",
        "They travel in the exported project, so a pipeline gates on the criteria the team agreed on rather than on flags a pipeline author happened to pass. A breached threshold fails the build exactly like a failed assertion.",
      ],
      items: [
        { term: "Pass rate / error rate", text: "Measured in basis points across the cases that actually ran. Quarantined cases are excluded, so the rate matches what the gate counts." },
        { term: "Latency percentile", text: "p50, p75, p90, p95, or p99 by nearest rank — the reported value is always a duration some request really took, never an interpolation." },
        { term: "Slowest and mean", text: "For when the tail is the whole story, or when it is not." },
        { term: "Throughput and run duration", text: "Requests per minute, and the wall-clock budget for the whole run." },
        { term: "Undocumented findings", text: "A ceiling on drift, which is what turns the check below into a gate." },
        { term: "Scope", text: "A threshold can name the endpoints it applies to, so a report export does not force a search endpoint's budget to be loosened." },
      ],
      note: "A threshold with no sample to measure reports \"not measured\" and never fails the build. A gate that goes green because nothing was sampled is worse than no gate.",
    },
    {
      id: "undocumented-behaviour",
      title: "Behaviour the spec never documented",
      paragraphs: [
        "Every assertion checks something a person thought to write down. This checks the opposite direction — everything the API did that the spec never declared — which is exactly the change that breaks a consumer silently, because no test was ever written for undocumented behaviour.",
        "Findings appear on the Quality tab after a run and in the headless report. An endpoint that documents no responses is reported as unchecked, never as clean.",
      ],
      items: [
        { term: "Undocumented status", text: "A status the operation never declared. A lone `default` response does not count as documenting every status." },
        { term: "Undocumented content type", text: "A documented media type the response did not honour, compared without charset parameters." },
        { term: "Undocumented field", text: "A response field the matching schema does not declare. A schema that allows extra properties is respected — that is documentation, not drift." },
        { term: "Missing documented field", text: "A required field the response did not return, which is drift in the other direction." },
      ],
      note: "A field documented in any oneOf or anyOf branch counts as documented. Findings per response are bounded, so one wrong response cannot flood a report.",
    },
    {
      id: "failure-shrinking",
      title: "Minimising a failure",
      paragraphs: [
        "A generated case fails with everything it happened to send: forty body fields, six query parameters, a header nobody looked at. The first thing anyone does with that is start deleting parts by hand. Minimising does the deleting mechanically and keeps only what the failure needs.",
        "Open a failed case in a report and choose Minimise failure, or pass `--shrink` headlessly. Each reduced request is replayed and the case's own assertions are re-evaluated, so a reduction is kept only when the *same* assertions still fail.",
      ],
      items: [
        { term: "Same failure or nothing", text: "Without that check, shrinking happily reduces a 422 into a 404 and reports a different bug." },
        { term: "Credentials are never removed", text: "Authorization, cookies, credential query names, and credential body keys stay. Removing one would shrink an authorization failure into an authentication one." },
        { term: "Required inputs are weakened, not dropped", text: "A required body field is replaced with a simpler value instead of being removed, because removing it tests a different contract." },
        { term: "Bounded and deterministic", text: "A replay budget caps the cost, candidates are tried in a fixed order, and the same failure always minimises to the same request." },
      ],
      note: "Minimising replays requests after the verdict is already decided, so it can never turn a pass into a failure.",
    },
    {
      id: "lifecycle-sequences",
      title: "Lifecycle sequences",
      paragraphs: [
        "Isolated cases can only test what an endpoint does to a resource somebody else created. Most real defects live between calls: an id that is returned but not readable, an update that reports success and persists nothing, a delete that leaves the resource fetchable.",
        "Suites → Workflows → Lifecycle sequences reads the shape of your paths, pairs each `/things` collection with its `/things/{id}` item path, and generates create → read → update → delete as one ordered workflow that carries the created identifier between steps.",
      ],
      steps: [
        "Open Suites, then Lifecycle sequences under Workflows.",
        "Review the proposed order, the identifier it will carry, and any warnings.",
        "Create it — the cases and the workflow are added and can be edited like anything else you authored.",
      ],
      items: [
        { term: "Deletion runs in teardown", text: "A sequence that leaks a row on every failure poisons the environment it runs in, so cleanup survives an earlier failure and a cancellation." },
        { term: "The identifier is extracted once", text: "Read from the create response and bound into every later path as a runtime variable, guarded so later steps skip rather than run against nothing." },
        { term: "Documented statuses win", text: "Assertions use the statuses your spec declares, falling back to the method's conventional ones only when it declares none." },
        { term: "Warnings before the button", text: "An assumed identifier field, a missing DELETE, or a read that documents no 404 are stated before you create the sequence, not discovered when it runs." },
      ],
    },
    {
      id: "assertion-ergonomics",
      title: "Authoring assertions faster",
      paragraphs: [
        "Typing a path, remembering a kind, and copying a value out of a viewer is three chances to assert the wrong thing. Suggest reads the response the case actually received and proposes assertions with the exact path and the exact value.",
        "A value that will differ on the next run is proposed as a type, never as an equality, because a suggestion that goes red tomorrow teaches people to ignore suggestions.",
      ],
      items: [
        { term: "Suggest", text: "On a test case. Each proposal names the coverage dimension it would close, and anything already asserted is shown but not offered again." },
        { term: "Use actual", text: "On a failed assertion in a report. Adopts the observed value, and narrows an existence or type check into an equality in the same click." },
        { term: "Bulk assertions", text: "Above the test list. Applies one edit across a selection, previewing every case that will be skipped and why before anything is written." },
      ],
      note: "A promoted latency budget is re-derived with headroom rather than pinned to the observed duration, which would guarantee a flake on the next run.",
    },
    {
      id: "spec-quality",
      title: "Spec quality",
      paragraphs: [
        "Generating tests from an incomplete spec produces confident, incomplete coverage: everything passes, the percentage looks healthy, and nothing was ever written for the statuses the spec forgot to declare. Spec quality bounds coverage, so it is scored beside it on the Quality tab.",
        "Twelve rules are graded by consequence rather than effort. An error means tests generated from this operation will be wrong or absent; a warning means they will be thin; a hint means a human reading the spec is slowed down.",
        "The score is shown twice: on the OpenAPI import preview, which is the cheapest moment to learn a spec is thin, and on the Quality tab beside coverage. The import preview scores the whole document rather than the selected operations, because the score is a property of the spec and must not move as boxes are ticked.",
      ],
      items: [
        { term: "Typed inputs", text: "Path parameters declared, parameters and request bodies given a schema — without one, boundary and invalid-type cases cannot be generated." },
        { term: "Documented responses", text: "At least one response, a 2xx among them, and a schema on every success response that carries a body." },
        { term: "The status checklist", text: "Per method: which of 400, 401, 403, 404, 409, 422, and 500 this operation leaves undocumented. Bodiless statuses and OPTIONS are exempt." },
        { term: "Substance", text: "An object schema with no properties passes every validation and documents nothing, so it is reported." },
      ],
      code: [
        "pnpm dlx contract-tester-cli lint testing/",
        "pnpm dlx contract-tester-cli lint testing/ --min-score 80",
        "pnpm dlx contract-tester-cli lint testing/ --fail-on-error",
      ].join("\n"),
      note: "The headless lint does not score descriptions or examples: a committed project excludes them by design, so failing on them would report a gap nobody can fix. The app scores them against the imported spec.",
    },
  ],
};
