import { describe, expect, it } from "vitest";
import type { ApiAssertion, ApiTestCase } from "@/lib/testing/types";
import {
  caseSchema,
  initialValue,
  newAssertion,
  normalizedAssertions,
} from "./test-case-editor-model";

function legacyCase(): ApiTestCase<ApiAssertion> {
  return {
    id: "case-one",
    endpointId: "endpoint-one",
    name: "Legacy case",
    enabled: true,
    requestVariant: "default",
    assertions: [{
      id: "assertion-one",
      kind: "status-equals",
      label: "Returns 200",
      enabled: true,
      expected: 200,
    }],
    source: "manual",
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
  };
}

describe("test case editor model", () => {
  it("migrates legacy assertions into declarative editor values", () => {
    expect(initialValue(legacyCase()).assertions[0]).toMatchObject({
      kind: "status-equals",
      config: { status: 200 },
    });
  });

  it("normalizes valid advanced assertions before persistence", () => {
    const assertion = newAssertion();
    const advanced = {
      ...assertion,
      kind: "numeric-between" as const,
      label: "Total is bounded",
      config: { path: "data.total", min: 0, max: 10 },
    };
    expect(normalizedAssertions([advanced])[0]).toEqual(advanced);
  });

  it("rejects malformed configuration and cases with no enabled assertion", () => {
    const malformed = {
      ...newAssertion(),
      kind: "numeric-between" as const,
      config: { path: "data.total", min: 10, max: 0 },
    };
    expect(caseSchema.safeParse({ name: "Case", description: "", assertions: [malformed] }).success)
      .toBe(false);
    expect(caseSchema.safeParse({
      name: "Case",
      description: "",
      assertions: [{ ...newAssertion(), enabled: false }],
    }).success).toBe(false);
  });
});
