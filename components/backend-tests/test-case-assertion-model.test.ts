import { describe, expect, test } from "vitest";
import type { ApiAssertion } from "@/lib/testing/types";
import {
  assertionSchema,
  changeAssertionKind,
  parseExpected,
} from "./test-case-assertion-model";
import { caseSchema } from "./test-case-editor-model";

function assertion(patch: Partial<ApiAssertion> = {}): ApiAssertion {
  return {
    id: "assertion-one",
    kind: "status-equals",
    label: "Expected response",
    enabled: true,
    expected: 200,
    ...patch,
  };
}

describe("assertion authoring model", () => {
  test("validates numeric assertion kinds", () => {
    expect(assertionSchema.safeParse(assertion({ expected: 200.5 })).success).toBe(false);
    expect(assertionSchema.safeParse(assertion({
      kind: "status-in",
      expected: parseExpected("status-in", "200, nope, 404"),
    })).success).toBe(false);
    expect(assertionSchema.safeParse(assertion({
      kind: "status-in",
      expected: parseExpected("status-in", "200, 404"),
    })).success).toBe(true);
    expect(assertionSchema.safeParse(assertion({
      kind: "response-time-under",
      expected: 0,
    })).success).toBe(false);
  });

  test("rejects invalid JSON and unsupported body types", () => {
    expect(assertionSchema.safeParse(assertion({
      kind: "body-path-equals",
      path: "data.id",
      expected: parseExpected("body-path-equals", "not-json"),
    })).success).toBe(false);
    expect(assertionSchema.safeParse(assertion({
      kind: "body-schema",
      expected: parseExpected("body-schema", '{"type":"object"}'),
    })).success).toBe(true);
    expect(assertionSchema.safeParse(assertion({
      kind: "body-path-type",
      path: "data.id",
      expected: "integer",
    })).success).toBe(false);
  });

  test("requires an enabled assertion", () => {
    const result = caseSchema.safeParse({
      name: "Case",
      description: "",
      assertions: [assertion({ enabled: false })],
    });
    expect(result.success).toBe(false);
  });

  test("resets incompatible expectations when the kind changes", () => {
    expect(changeAssertionKind(assertion({ expected: 418 }), "body-schema"))
      .toMatchObject({ kind: "body-schema", expected: { type: "object" } });
    expect(changeAssertionKind(assertion({ path: "data.id" }), "header-exists"))
      .toMatchObject({ kind: "header-exists", expected: undefined });
  });
});
