import type { DocDetail } from "../detail-types";

export const SPECIALISED_TESTING_DETAIL: DocDetail = {
  slug: "specialised-testing",
  overviewSectionId: "specialised-testing",
  title: "Performance and security testing",
  description:
    "Measure latency from a distribution, check the OWASP API categories from evidence you already have, run the same suite as each identity, and triage findings from contract scanners.",
  intro: [
    "Two specialised areas, and one rule shared between them: never report a number or a clean result the evidence does not support. A p99 from eleven requests is arithmetic, not evidence, and an empty findings list from an API nobody exercised says nothing about the API.",
    "Both are deliberately narrower than the dedicated tools. This is not a load generator and not an active scanner — it is a way to reuse tests you already trust to answer two more questions.",
  ],
  sections: [
    {
      id: "performance",
      title: "Performance profiles",
      paragraphs: [
        "A profile repeats the cases you already have under modest concurrency, so latency comes from a distribution rather than from one lucky request. The same executor and the same assertions are used — a separate performance mode that skipped assertions would report a healthy p95 for an endpoint returning the wrong thing.",
        "The ceilings are small on purpose: twenty concurrent users, five hundred iterations. A tool that lets a laptop launch ten thousand virtual users is a tool that will eventually be pointed at production by accident, and honest numbers from twenty beat dishonest ones from a thousand.",
      ],
      code: [
        "pnpm dlx contract-tester-cli run testing/ --perf smoke",
        "pnpm dlx contract-tester-cli run testing/ --perf baseline",
        "pnpm dlx contract-tester-cli run testing/ --perf sustained",
      ].join("\n"),
      items: [
        { term: "Ramp", text: "Users start spread across the ramp. Starting them all at once measures a thundering herd rather than steady state." },
        { term: "Think time", text: "A pause between a user's iterations, so a profile can model a real client rather than a tight loop." },
        { term: "Throughput", text: "Computed from wall clock, not summed latency — concurrency is the point, and dividing by summed request time reports a rate nobody achieved." },
        { term: "Abandoned iterations", text: "The time limit is a hard stop. What it cut short is counted and reported, because silently truncating makes throughput look better than it was." },
      ],
      note: "Below 100 samples the report says so, and asks you to read p95 and p99 as the slowest requests rather than as percentiles.",
    },
    {
      id: "api-security",
      title: "OWASP API checks, without sending anything",
      paragraphs: [
        "Testing → Security. Every check reads your endpoint documentation and the responses past runs already produced. Nothing is sent — an active scanner pointed at an API by somebody who has not thought about it is how a testing tool causes an incident.",
        "A category with nothing to read is reported as not assessed rather than as clean, and listed with the reason.",
      ],
      items: [
        { term: "Broken authentication (API2)", text: "A successful unauthenticated call to an endpoint the spec marks as requiring credentials." },
        { term: "Excessive data exposure (API3)", text: "A response body carrying a property named like a password, token, or card number." },
        { term: "Resource consumption (API4)", text: "A pagination parameter with no documented maximum, so a caller may request an unbounded page." },
        { term: "SSRF (API7)", text: "A parameter that accepts a URL the server may fetch. A review prompt, stated as one — not a confirmed vulnerability." },
        { term: "Misconfiguration (API8)", text: "Missing security headers, stack-disclosing headers, and CORS that allows any origin together with credentials." },
        { term: "Inventory (API9)", text: "An endpoint that is reachable but documents no responses." },
      ],
      note: "The access-control categories (API1 and API5) are covered by the persona matrix instead, because they cannot be judged without somebody stating the expected boundary first.",
    },
    {
      id: "personas",
      title: "The authorisation matrix",
      paragraphs: [
        "Most authorisation bugs are invisible to a single-identity suite: every test passes as an admin, and nobody notices that a member could have called the same endpoint. The only way to see it is to run the same request as somebody who should be refused, and assert the refusal.",
        "A persona is an identity plus what it should be allowed to do. Run the suite once as each — including anonymous — naming each run after its persona, and the matrix compares what happened against what you said should happen.",
      ],
      items: [
        { term: "Unexpected access", text: "High severity, and the only finding here that is a vulnerability rather than a mistake." },
        { term: "Unexpected refusal", text: "Medium. Usually the matrix is wrong, occasionally the API is." },
        { term: "Unmeasured", text: "A pair that produced no response proves nothing either way, and is counted separately from a pass." },
        { term: "Unlisted pairs default to denied", text: "An endpoint nobody thought about should be closed, not open." },
      ],
      note: "A 404 is not read as a refusal. Hiding an object behind one is legitimate, but treating it as authorisation would also mark a genuinely missing record as a passing access check.",
    },
    {
      id: "findings",
      title: "Findings from contract scanners",
      paragraphs: [
        "Import Slither JSON or SARIF from Echidna or Halmos. Import only — real analysis needs the contract source or its compiled form, which is outside this tool's ABI-only scope, and rebuilding Slither badly would be worse than reading its output well.",
        "The value added here is lifecycle. A scanner re-reports everything on every run, so its raw output cannot gate a deploy: the same twelve findings appear forever and the gate is either always red or switched off.",
      ],
      items: [
        { term: "Stable identity", text: "Keyed on rule and location, never the message — messages carry line numbers, so keying on them would discard triage after an unrelated edit." },
        { term: "Triage survives a rescan", text: "Acknowledged and accepted-risk states persist; a finding that reappears after being fixed becomes new again." },
        { term: "Nothing is deleted", text: "A finding that stops appearing is marked fixed, so a regression is visible next time." },
        { term: "Accepting a risk needs a reason", text: "Without one it is indistinguishable from ignoring it, and leaves nobody to ask when it matters." },
      ],
      note: "Accepted risks stay listed in the report. A suppression that disappears is one nobody revisits.",
    },
  ],
};
