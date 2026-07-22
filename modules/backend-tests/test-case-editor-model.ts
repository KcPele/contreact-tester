import { z } from "zod";
import type { ApiAssertion, ApiTestCase } from "@/lib/testing/types";
import { assertionSchema } from "./test-case-assertion-model";

export type EditableCase = Pick<
  ApiTestCase,
  "name" | "description" | "enabled" | "requestVariant" | "assertions"
>;

export const caseSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120),
  description: z.string().max(500),
  assertions: z.array(assertionSchema).min(1, "Add at least one assertion."),
}).superRefine((testCase, context) => {
  if (!testCase.assertions.some((assertion) => assertion.enabled)) {
    context.addIssue({
      code: "custom",
      path: ["assertions"],
      message: "Enable at least one assertion.",
    });
  }
});

export function newAssertion(): ApiAssertion {
  return {
    id: crypto.randomUUID(),
    kind: "status-equals",
    label: "Returns 200",
    enabled: true,
    expected: 200,
  };
}

export function initialValue(testCase?: ApiTestCase): EditableCase {
  return testCase
    ? {
        name: testCase.name,
        description: testCase.description ?? "",
        enabled: testCase.enabled,
        requestVariant: testCase.requestVariant,
        assertions: testCase.assertions.map((assertion) => ({ ...assertion })),
      }
    : {
        name: "",
        description: "",
        enabled: true,
        requestVariant: "default",
        assertions: [newAssertion()],
      };
}
