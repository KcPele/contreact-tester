import {
  ASSERTION_EDITOR_CATALOGUE,
  ASSERTION_GROUPS,
  assertionKindsForGroup,
} from "@/modules/backend-tests/assertion-editor-catalogue";
import type { AnyAssertionKind } from "@/lib/testing/types";
import type { DocDefinitionItem, DocDetail } from "../detail-types";

type AssertionExplanation = {
  text: string;
  example: string;
};

const EXPLANATIONS: Record<AnyAssertionKind, AssertionExplanation> = {
  "status-equals": { text: "Passes only when the response has one exact HTTP status.", example: "Use 201 for a create endpoint that must return Created." },
  "status-in": { text: "Passes when the response status is any value in an allowed list.", example: "Allow 200, 202, or 204 for an asynchronous action." },
  "status-class": { text: "Matches the first digit of the HTTP status from 1xx through 5xx.", example: "Choose class 2 to accept any successful response." },
  "status-between": { text: "Requires the HTTP status to fall inside an inclusive numeric range.", example: "Set 200 through 299 for a success-only policy." },
  "status-not": { text: "Fails when the response status appears in the forbidden list.", example: "Forbid 500, 502, 503, and 504 to catch server failures." },
  "header-exists": { text: "Checks that a response header is present, regardless of its value.", example: "Require x-request-id for observability." },
  "header-missing": { text: "Checks that a response header is not present.", example: "Ensure x-debug is absent in production responses." },
  "header-equals": { text: "Compares the complete response-header value with an exact string.", example: "Require x-api-version to equal 2026-01." },
  "header-contains": { text: "Checks that a header includes a string, optionally respecting case.", example: "Require cache-control to contain no-store." },
  "header-regex": { text: "Matches a header with the bounded safe-regular-expression engine.", example: "Check that an ETag is present in the expected quoted format." },
  "content-type": { text: "Compares the normalized media type and ignores parameters such as charset.", example: "application/json matches application/json; charset=utf-8." },
  "cookie-exists": { text: "Finds a named cookie in all Set-Cookie response headers.", example: "Require the session cookie after sign-in." },
  "cookie-attribute": { text: "Checks one attribute on a named response cookie.", example: "Require session Secure and HttpOnly, or SameSite=lax." },
  "body-path-exists": { text: "Passes when the selected JSON body path resolves, including when its value is null.", example: "Require data.user.id." },
  "body-path-missing": { text: "Passes only when the selected JSON body path does not resolve.", example: "Ensure debug.stack is not exposed." },
  "body-path-equals": { text: "Deep-compares the value at a JSON body path with the configured JSON value.", example: "Require status to equal true or data.count to equal 0." },
  "body-path-not-equals": { text: "Passes when the resolved body value differs from the configured JSON value.", example: "Ensure data.state is not disabled." },
  "body-path-contains": { text: "Checks containment for strings, arrays, or objects using the configured JSON value.", example: "Require a roles array to contain admin or an object to contain selected fields." },
  "body-path-type": { text: "Checks the JSON type at a path, with integer distinguished from other numbers.", example: "Require data.items to be an array and data.total to be an integer." },
  "body-schema": { text: "Validates the complete response body against a bounded JSON Schema.", example: "Require an object with data and status properties." },
  "body-path-schema": { text: "Validates only the value at one body path against JSON Schema.", example: "Validate data.user while allowing the outer envelope to vary." },
  "string-prefix": { text: "Requires a string value to start with the configured text.", example: "Require data.id to start with usr_." },
  "string-suffix": { text: "Requires a string value to end with the configured text.", example: "Require data.filename to end with .json." },
  "string-regex": { text: "Matches a body string with the bounded safe-regular-expression engine.", example: "Validate a documented identifier shape without executing arbitrary regex behavior." },
  "string-length": { text: "Checks a string character length against an optional minimum and maximum.", example: "Require a display name between 1 and 120 characters." },
  "numeric-gt": { text: "Requires a numeric body value to be strictly greater than the configured value.", example: "Require data.total to be greater than 0." },
  "numeric-gte": { text: "Requires a numeric body value to be greater than or equal to the configured value.", example: "Require data.balance to be at least 0." },
  "numeric-lt": { text: "Requires a numeric body value to be strictly less than the configured value.", example: "Require data.utilization to be less than 100." },
  "numeric-lte": { text: "Requires a numeric body value to be less than or equal to the configured value.", example: "Require data.pageSize to be at most 100." },
  "numeric-between": { text: "Checks a number against lower and upper bounds with independently inclusive edges.", example: "Require a percentage from 0 through 100 inclusive." },
  "numeric-approx": { text: "Checks that a number is within an absolute tolerance of the expected value.", example: "Accept 1.0 with a tolerance of 0.01 for rounded calculations." },
  "array-length": { text: "Checks an array item count against an optional minimum and maximum.", example: "Require at most 100 results and at least one result." },
  "array-contains": { text: "Passes when an array contains one deeply equal JSON value.", example: "Require permissions to contain read." },
  "array-contains-all": { text: "Requires every configured JSON value to appear in the array; order does not matter.", example: "Require roles to include both viewer and editor." },
  "array-set-equals": { text: "Compares arrays as sets, ignoring order while requiring the same unique values.", example: "Verify an unordered capability list." },
  "array-order-equals": { text: "Deep-compares every array item in the configured order.", example: "Verify a priority-sorted status sequence." },
  "array-unique": { text: "Fails when any two array values are deeply equal.", example: "Ensure returned identifiers have no duplicates." },
  "object-size": { text: "Checks the number of own properties on a JSON object.", example: "Require a metadata object to contain between 1 and 10 fields." },
  "object-contains": { text: "Requires an object to contain the configured fields and deeply equal values while allowing extras.", example: "Require data to contain status=true without fixing every response field." },
  "date-valid": { text: "Requires an ISO timestamp with timezone or an epoch-millisecond value that can be parsed safely.", example: "Validate data.createdAt before making chronological comparisons." },
  "date-before": { text: "Requires the timestamp at a body path to occur before the configured timestamp.", example: "Ensure expiresAt is before a policy deadline." },
  "date-after": { text: "Requires the timestamp at a body path to occur after the configured timestamp.", example: "Ensure createdAt is after the migration date." },
  "date-within-window": { text: "Requires a timestamp to be inside the configured inclusive start/end window.", example: "Verify an event belongs to the expected reporting period." },
  "date-freshness": { text: "Compares a timestamp with the test runner clock using maximum age and optional future skew.", example: "Require updatedAt to be no older than five minutes and no more than five seconds ahead." },
  "response-time-under": { text: "Requires the complete request duration to be at or below the configured millisecond ceiling.", example: "Set 2000 ms for an interactive API latency budget." },
  "payload-size": { text: "Compares exact raw response-body bytes with a threshold or inclusive range.", example: "Fail responses larger than 1 MiB with lte 1048576." },
};

function configSummary(kind: AnyAssertionKind): string {
  return ASSERTION_EDITOR_CATALOGUE[kind].fields
    .map((field) => `${field.label}${field.optional ? " (optional)" : ""}`)
    .join(", ");
}

function assertionItems(group: (typeof ASSERTION_GROUPS)[number]): DocDefinitionItem[] {
  return assertionKindsForGroup(group).map((kind) => ({
    term: `${ASSERTION_EDITOR_CATALOGUE[kind].label} · ${kind}`,
    text: EXPLANATIONS[kind].text,
    config: configSummary(kind),
    example: EXPLANATIONS[kind].example,
  }));
}

export const ASSERTION_DOC_KINDS = Object.keys(EXPLANATIONS) as AnyAssertionKind[];

export const ASSERTIONS_DETAIL: DocDetail = {
  slug: "assertions",
  overviewSectionId: "assertions",
  title: "Assertions and reusable templates",
  description: "Configure every deterministic assertion supported by Contract Tester and understand exactly what each result means.",
  intro: [
    "Assertions are the only authority that decides whether a completed API request passed or failed. A case passes when every enabled assertion passes; disabled assertions are retained but ignored.",
    "Open Testing → Tests, expand a case, and use Add assertion. Give each rule a useful label, choose its assertion type, configure the displayed fields, then save the case. The editor validates unsafe paths, invalid ranges, unsupported regex patterns, timestamps, schemas, and malformed JSON before the case can run.",
  ],
  sections: [
    {
      id: "paths-and-values",
      title: "Body paths and configured values",
      paragraphs: [
        "Body paths use dot notation with numeric array indexes, for example data.items.0.id. Choose paths that exist in the response shape you intend to test. Missing paths fail positive assertions such as Body path equals and naturally pass Body path is missing.",
        "Fields marked JSON accept JSON values rather than plain text. Enter strings with quotes, and enter objects, arrays, booleans, numbers, or null using valid JSON. Header names are compared case-insensitively. Labels describe the policy in reports and do not change evaluation.",
      ],
      code: "data.items.0.id\n\"expected string\"\n{\"status\":true}\n[\"viewer\",\"editor\"]",
      note: "Avoid assertions against credentials or volatile values. Prefer shape, type, range, presence, and policy checks that remain deterministic across runs.",
    },
    { id: "status", title: "Status assertions", items: assertionItems("Status") },
    { id: "headers-cookies", title: "Headers and cookie assertions", items: assertionItems("Headers & cookies") },
    { id: "body", title: "Body, string, numeric, and schema assertions", items: assertionItems("Body") },
    { id: "collections", title: "Collection assertions", items: assertionItems("Collections") },
    { id: "dates", title: "Date and freshness assertions", items: assertionItems("Dates") },
    { id: "performance", title: "Performance and payload assertions", items: assertionItems("Performance") },
    {
      id: "templates",
      title: "Apply and maintain templates",
      steps: [
        "Open Templates inside the test-case editor.",
        "Choose a policy template such as response envelope, pagination, cache control, CORS, cookie security, rate limiting, latency, or payload budget.",
        "Review the template parameters and apply it. Generated assertions remain disabled or enabled according to the template policy.",
        "Edit labels or values for endpoint-specific behavior. Applying the same template again updates its stable assertions instead of duplicating them.",
      ],
      note: "Templates accelerate configuration; they do not weaken validation or change how assertion results are calculated.",
    },
    {
      id: "result-meaning",
      title: "Read assertion results",
      items: [
        { term: "Expected", text: "The normalized configuration evaluated by the runner. Reports preserve a bounded, redacted representation." },
        { term: "Actual", text: "The status, header, cookie, body value, duration, or byte count observed from the response." },
        { term: "Message", text: "A deterministic explanation of why the rule passed or failed." },
        { term: "Case outcome", text: "One failed enabled assertion fails the case. Transport or configuration failures produce an error instead of an assertion failure." },
      ],
    },
  ],
};
