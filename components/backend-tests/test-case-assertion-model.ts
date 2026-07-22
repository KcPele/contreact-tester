import { z } from "zod";
import type { ApiAssertion, AssertionKind } from "@/lib/testing/types";

export const ASSERTION_KINDS = [
  "status-equals",
  "status-in",
  "response-time-under",
  "header-exists",
  "header-equals",
  "body-path-exists",
  "body-path-equals",
  "body-path-type",
  "body-schema",
] as const satisfies readonly AssertionKind[];

type ExpectedInput = "none" | "number" | "statuses" | "json" | "text";
type InvalidExpectedValue = { __invalidExpected: true; raw: string };

const BODY_TYPES = [
  "string",
  "number",
  "integer",
  "boolean",
  "object",
  "array",
  "null",
] as const;

export const ASSERTION_CONFIG: Record<
  AssertionKind,
  {
    label: string;
    pathLabel?: string;
    pathPlaceholder?: string;
    expectedInput: ExpectedInput;
    expectedPlaceholder?: string;
    defaultExpected?: unknown;
  }
> = {
  "status-equals": { label: "Status equals", expectedInput: "number", defaultExpected: 200 },
  "status-in": {
    label: "Status is one of",
    expectedInput: "statuses",
    expectedPlaceholder: "200, 201",
    defaultExpected: [200, 201],
  },
  "response-time-under": {
    label: "Response time under",
    expectedInput: "number",
    defaultExpected: 2_000,
  },
  "header-exists": {
    label: "Header exists",
    pathLabel: "Header name",
    pathPlaceholder: "content-type",
    expectedInput: "none",
  },
  "header-equals": {
    label: "Header equals",
    pathLabel: "Header name",
    pathPlaceholder: "content-type",
    expectedInput: "text",
    defaultExpected: "",
  },
  "body-path-exists": {
    label: "Body path exists",
    pathLabel: "Body path",
    pathPlaceholder: "data.id",
    expectedInput: "none",
  },
  "body-path-equals": {
    label: "Body path equals",
    pathLabel: "Body path",
    pathPlaceholder: "data.id",
    expectedInput: "json",
    defaultExpected: null,
  },
  "body-path-type": {
    label: "Body path type",
    pathLabel: "Body path",
    pathPlaceholder: "data.id",
    expectedInput: "text",
    defaultExpected: "string",
  },
  "body-schema": {
    label: "Body matches schema",
    expectedInput: "json",
    expectedPlaceholder: '{"type":"object"}',
    defaultExpected: { type: "object" },
  },
};

function invalidExpected(raw: string): InvalidExpectedValue {
  return { __invalidExpected: true, raw };
}

export function isInvalidExpected(value: unknown): value is InvalidExpectedValue {
  return Boolean(
    value &&
    typeof value === "object" &&
    "__invalidExpected" in value &&
    (value as InvalidExpectedValue).__invalidExpected === true
  );
}

export function expectedText(assertion: ApiAssertion): string {
  if (assertion.expected === undefined) return "";
  if (isInvalidExpected(assertion.expected)) return assertion.expected.raw;
  if (assertion.kind === "status-in" && Array.isArray(assertion.expected)) {
    return assertion.expected.join(", ");
  }
  if (typeof assertion.expected === "string") return assertion.expected;
  return JSON.stringify(assertion.expected);
}

export function parseExpected(kind: AssertionKind, value: string): unknown {
  const input = ASSERTION_CONFIG[kind].expectedInput;
  if (input === "number") {
    const parsed = Number(value);
    return Number.isFinite(parsed) && value.trim() !== ""
      ? parsed
      : invalidExpected(value);
  }
  if (input === "statuses") {
    const entries = value.split(",").map((item) => item.trim());
    const parsed = entries.map(Number);
    return entries.length > 0 && entries.every(Boolean) && parsed.every(Number.isInteger)
      ? parsed
      : invalidExpected(value);
  }
  if (input === "json") {
    try {
      return JSON.parse(value) as unknown;
    } catch {
      return invalidExpected(value);
    }
  }
  return value;
}

export function changeAssertionKind(
  assertion: ApiAssertion,
  kind: AssertionKind
): ApiAssertion {
  const config = ASSERTION_CONFIG[kind];
  return {
    ...assertion,
    kind,
    path: config.pathLabel ? assertion.path : undefined,
    expected: config.expectedInput === "none" ? undefined : config.defaultExpected,
  };
}

export const assertionSchema = z.object({
  id: z.string(),
  kind: z.enum(ASSERTION_KINDS),
  label: z.string().trim().min(1, "Every assertion needs a label."),
  enabled: z.boolean(),
  path: z.string().optional(),
  expected: z.unknown().optional(),
}).superRefine((assertion, context) => {
  const config = ASSERTION_CONFIG[assertion.kind];
  if (config.pathLabel && !assertion.path?.trim()) {
    context.addIssue({ code: "custom", message: `${config.pathLabel} is required.` });
  }
  if (
    config.expectedInput !== "none" &&
    (assertion.expected === undefined || assertion.expected === "" ||
      (Array.isArray(assertion.expected) && assertion.expected.length === 0))
  ) {
    context.addIssue({ code: "custom", message: "An expected value is required." });
  }
  if (isInvalidExpected(assertion.expected)) {
    context.addIssue({ code: "custom", message: "Enter a valid expected value." });
    return;
  }
  if (assertion.kind === "status-equals" && !Number.isInteger(assertion.expected)) {
    context.addIssue({ code: "custom", message: "Status must be an integer." });
  }
  if (
    assertion.kind === "status-in" &&
    (!Array.isArray(assertion.expected) || assertion.expected.length === 0 ||
      !assertion.expected.every(Number.isInteger))
  ) {
    context.addIssue({ code: "custom", message: "Enter one or more integer statuses." });
  }
  if (
    assertion.kind === "response-time-under" &&
    (typeof assertion.expected !== "number" ||
      !Number.isFinite(assertion.expected) || assertion.expected <= 0)
  ) {
    context.addIssue({ code: "custom", message: "Response time must be a positive number." });
  }
  if (
    assertion.kind === "body-path-type" &&
    !BODY_TYPES.includes(assertion.expected as (typeof BODY_TYPES)[number])
  ) {
    context.addIssue({
      code: "custom",
      message: `Body type must be one of: ${BODY_TYPES.join(", ")}.`,
    });
  }
  if (
    assertion.kind === "body-schema" &&
    (!assertion.expected || typeof assertion.expected !== "object" ||
      Array.isArray(assertion.expected))
  ) {
    context.addIssue({ code: "custom", message: "Schema must be a valid JSON object." });
  }
});
