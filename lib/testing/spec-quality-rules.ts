/**
 * The rule catalogue, kept apart from the evaluator so a rule's wording can be
 * reviewed as documentation rather than read out of a switch statement.
 *
 * Severity is a judgement about consequence, not about effort: an `error` means
 * tests generated from this operation will be wrong or absent, a `warning`
 * means they will be thin, and `info` means a human reading the spec will be
 * slowed down.
 */

export type SpecQualitySeverity = "error" | "warning" | "info";

export const SPEC_QUALITY_RULE_IDS = [
  "path-parameter-declared",
  "parameter-schema",
  "parameter-description",
  "request-body-documented",
  "request-body-schema",
  "response-documented",
  "success-response-documented",
  "response-schema",
  "response-schema-properties",
  "response-description",
  "response-example",
  "error-responses-documented",
] as const;

export type SpecQualityRuleId = (typeof SPEC_QUALITY_RULE_IDS)[number];

export type SpecQualityRule = {
  id: SpecQualityRuleId;
  severity: SpecQualitySeverity;
  title: string;
  /** What to change in the spec, phrased as an action. */
  hint: string;
};

export const SPEC_QUALITY_RULES: readonly SpecQualityRule[] = [
  {
    id: "path-parameter-declared",
    severity: "error",
    title: "Path parameters are declared",
    hint: "Declare every {name} in the path as a path parameter, or the value substituted at run time is a guess.",
  },
  {
    id: "parameter-schema",
    severity: "error",
    title: "Parameters are typed",
    hint: "Give each parameter a schema. Boundary and invalid-type cases cannot be generated for an untyped parameter.",
  },
  {
    id: "parameter-description",
    severity: "info",
    title: "Parameters are described",
    hint: "Describe what each parameter selects or filters, so a reviewer can tell a wrong value from a valid one.",
  },
  {
    id: "request-body-documented",
    severity: "warning",
    title: "Write methods document a request body",
    hint: "Document the request body for POST, PUT, and PATCH, or state explicitly that the method takes none.",
  },
  {
    id: "request-body-schema",
    severity: "error",
    title: "Request bodies are typed",
    hint: "Give the request body a schema so generated payloads match the contract instead of an example.",
  },
  {
    id: "response-documented",
    severity: "error",
    title: "At least one response is documented",
    hint: "Document the responses this operation returns. An operation with none can only be tested by guesswork.",
  },
  {
    id: "success-response-documented",
    severity: "error",
    title: "A success response is documented",
    hint: "Document the 2xx this operation returns, so a happy-path case has a status to assert.",
  },
  {
    id: "response-schema",
    severity: "error",
    title: "Success responses are typed",
    hint: "Give each success response a schema. Without one, a schema assertion checks nothing.",
  },
  {
    id: "response-schema-properties",
    severity: "warning",
    title: "Response objects declare properties",
    hint: "An object schema with no properties passes every validation. Declare the fields it actually returns.",
  },
  {
    id: "response-description",
    severity: "info",
    title: "Responses are described",
    hint: "Describe what each response means, so an error status is actionable rather than a number.",
  },
  {
    id: "response-example",
    severity: "info",
    title: "A response carries an example",
    hint: "Add an example to at least one response. Mocks and generated bodies fall back to synthesized values without one.",
  },
  {
    id: "error-responses-documented",
    severity: "warning",
    title: "The error checklist is documented",
    hint: "Document the error statuses this method can return. An undocumented status is a status nobody wrote a test for.",
  },
];
