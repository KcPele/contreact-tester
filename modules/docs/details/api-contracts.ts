import type { DocDetail } from "../detail-types";

export const API_CONTRACTS_DETAIL: DocDetail = {
  slug: "api-contracts",
  overviewSectionId: "api-contracts",
  title: "API contracts and breaking changes",
  description:
    "Record what consumers depend on, classify every change by who it breaks, version and deprecate deliberately, and import AsyncAPI, Protobuf, and Arazzo.",
  intro: [
    "A schema says which shapes are legal. A contract says which shapes somebody relies on — and you can break the second without breaking the first. A provider can stay perfectly schema-valid while deleting the one field a consumer reads.",
    "So the question before a deploy is not \"is the spec still valid?\" but \"does anything still depend on what I removed?\". Everything here answers that in a different way.",
  ],
  sections: [
    {
      id: "direction",
      title: "Requests and responses break in opposite directions",
      paragraphs: [
        "This is the idea the whole feature rests on. Tightening a request breaks callers: a new required field is one they are not sending. Loosening a response breaks them too: a field they read is suddenly absent.",
        "A tool that treats \"added a required property\" as one thing regardless of where it sits will call half of these backwards, which is why every comparison here is judged by direction.",
      ],
      items: [
        { term: "New required request field", text: "Breaking — no existing caller sends it." },
        { term: "New response field", text: "Additive — more than callers asked for." },
        { term: "Removed response field", text: "Breaking — callers may read it." },
        { term: "Response field no longer guaranteed", text: "Breaking — this is what produces undefined at a caller." },
        { term: "Narrowed request enum", text: "Breaking — a caller may be sending a value you no longer accept." },
        { term: "Widened response enum", text: "Breaking — a case the caller has no branch for." },
        { term: "Type change", text: "Breaking in both directions. Neither side can absorb it." },
      ],
      note: "An operation whose schema is undocumented on either side is reported as unchecked, never as clean. An empty breaking list from a spec that documents nothing is not evidence of compatibility.",
    },
    {
      id: "consumers",
      title: "Recording what consumers depend on",
      paragraphs: [
        "Testing → Contracts → Observed traffic. Turn recording on and use the API as a consumer would: the proxy already sees every request, which makes it the cheapest source of truth about real usage.",
        "Only shape is stored — paths, statuses, and field names. No values, and credential-bearing inputs are not recorded even by name. Real traffic carries tokens and customer data, and a testing tool that quietly accumulated those would be a liability rather than an asset.",
      ],
      steps: [
        "Turn on recording for the backend. It is off by default and per backend, so it is never left on for an API somebody forgot about.",
        "Exercise the API — play endpoints, run a suite, use the app that calls it.",
        "Name the consumer and record it. The observed operations become its expectations.",
      ],
      note: "Response fields are recorded as \"reads\". The proxy sees what a consumer received, not what it looked at, so review a recorded contract before trusting it as a deploy gate.",
    },
    {
      id: "deploy",
      title: "Is it safe to deploy?",
      paragraphs: [
        "Each recorded consumer is verified against the endpoints configured now. A violation names the consumer, the operation, and the field — so \"not safe\" is a work item rather than a veto.",
        "The consumer count sits beside the verdict on purpose: \"safe\" means every *recorded* consumer verified, and says nothing about consumers nobody recorded.",
      ],
      items: [
        { term: "Operation removed", text: "The consumer calls something that no longer exists." },
        { term: "Status no longer documented", text: "The consumer has handling for a status you stopped promising." },
        { term: "Field the consumer reads is gone", text: "Checked against successful responses only — a path read from an error body is often defensive." },
        { term: "New required input", text: "The provider now demands something the consumer does not send." },
      ],
    },
    {
      id: "versioning",
      title: "Versions are derived, not typed",
      paragraphs: [
        "Given the change classification, the version bump follows: any breaking change is a major, any additive change is a minor, and nothing else is a patch. For an API contract, \"patch\" means the shape did not change at all.",
        "A version that under-numbers a breaking change is rejected — shipping one as a patch means every consumer's dependency range picks it up automatically. Over-numbering is a judgement call and is allowed.",
      ],
    },
    {
      id: "deprecation",
      title: "Deprecation with a date on it",
      paragraphs: [
        "A deprecation without a sunset date is a wish. Declaring one records the reason, the replacement, who decided, and the date after which the operation may be removed.",
        "The release check then enforces it: removing an operation that was never deprecated, or removing one before its sunset date, is reported as a policy violation. An expired window on an operation that is still shipping is flagged as overdue rather than quietly ignored.",
      ],
      note: "Deprecating is admin-only. It is a promise made on behalf of the team, and a later removal depends on it having been made.",
    },
    {
      id: "formats",
      title: "Beyond OpenAPI",
      paragraphs: [
        "The import dialog detects the format from the content rather than the file extension — a `.json` file can be OpenAPI, Swagger, or AsyncAPI, and an extension is a guess about a file rather than a fact about it.",
      ],
      items: [
        { term: "OpenAPI 3.x and Swagger 2.0", text: "Fully executable, as before." },
        { term: "AsyncAPI 2.x and 3.x", text: "Channels and message payloads are imported as documented contracts. Nothing is sent — there is no request/response pair to execute." },
        { term: "Protobuf / gRPC", text: "Services, methods, and message shapes are read from a .proto. Methods appear at their real gRPC path, documented but not yet executable." },
        { term: "GraphQL", text: "Each root field becomes a POST with a ready-made query body and variables. Executable, because GraphQL is HTTP underneath." },
        { term: "Arazzo", text: "Workflows import and export for interchange with other tooling. Import previews what it matched and what it could not." },
      ],
      note: "64-bit integers are declared as strings, matching proto3 JSON encoding. Declaring them as numbers would invite silent precision loss. GraphQL answers 200 even when an operation failed, so its imported responses document an `errors` array — assert that it is absent rather than trusting the status.",
    },
    {
      id: "in-ci",
      title: "In a pull request",
      paragraphs: [
        "The same comparison runs headlessly. Commit the previous release's project, export the current one, and diff them. Consumer contracts are supplied as a file so the gate answers the deploy question rather than only the change question.",
      ],
      code: [
        "pnpm dlx contract-tester-cli diff baseline/ testing/ --fail-on-breaking",
        "pnpm dlx contract-tester-cli diff baseline/ testing/ --consumers consumers.json",
      ].join("\n"),
      items: [
        { term: "--fail-on-breaking", text: "Exits 1 on any breaking change, whether or not anyone is known to depend on it." },
        { term: "--consumers <file>", text: "Verifies recorded consumers. A consumer that would break fails the build regardless of that flag — this is not a style question." },
      ],
      note: "Without consumer contracts the output says so explicitly, rather than reporting a clean result that only means nobody was checked.",
    },
  ],
};
