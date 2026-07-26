import { z } from "zod";
import { normalizeAssertion } from "@/lib/testing/assertion-normalization";
import {
  isSupportedAssertionKind,
} from "@/lib/testing/assertion-normalization";
import type {
  ApiTestCase,
  DeclarativeApiAssertion,
} from "@/lib/testing/types";
import {
  createDeclarativeAssertion,
} from "./assertion-editor-catalogue";

export type EditableAssertion = Omit<DeclarativeApiAssertion, "config"> & {
  config: Record<string, unknown>;
};

export type EditableCase = Omit<Pick<
  ApiTestCase,
  "name" | "description" | "enabled" | "requestVariant" | "assertions"
>, "assertions"> & { assertions: EditableAssertion[] };

export const caseSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120),
  description: z.string().max(500),
  assertions: z.array(z.custom<EditableAssertion>()).min(1, "Add at least one assertion."),
}).superRefine((testCase, context) => {
  if (!testCase.assertions.some((assertion) => assertion.enabled)) {
    context.addIssue({
      code: "custom",
      path: ["assertions"],
      message: "Enable at least one assertion.",
    });
  }
  testCase.assertions.forEach((assertion, index) => {
    const result = normalizeAssertion(assertion);
    if (!result.ok) {
      const issue = result.errors[0];
      context.addIssue({
        code: "custom",
        path: ["assertions", index],
        message: `${assertion.label || "Assertion"}: ${issue?.message ?? "Invalid configuration"}`,
      });
    }
  });
});

export function newAssertion(): EditableAssertion {
  return createDeclarativeAssertion("status-equals") as EditableAssertion;
}

function editableAssertion(assertion: ApiTestCase["assertions"][number]): EditableAssertion {
  const normalized = normalizeAssertion(assertion);
  if (normalized.ok) return normalized.assertion as EditableAssertion;
  if (isSupportedAssertionKind(assertion.kind)) {
    const fallback = createDeclarativeAssertion(assertion.kind);
    return {
      ...fallback,
      id: assertion.id,
      label: assertion.label || fallback.label,
      enabled: false,
    } as EditableAssertion;
  }
  return newAssertion();
}

export function normalizedAssertions(assertions: EditableAssertion[]): DeclarativeApiAssertion[] {
  return assertions.map((assertion) => {
    const result = normalizeAssertion(assertion);
    if (!result.ok) throw new Error(result.errors[0]?.message ?? "Invalid assertion");
    return result.assertion;
  });
}

export function initialValue(testCase?: ApiTestCase): EditableCase {
  return testCase
    ? {
        name: testCase.name,
        description: testCase.description ?? "",
        enabled: testCase.enabled,
        requestVariant: testCase.requestVariant,
        assertions: testCase.assertions.map(editableAssertion),
      }
    : {
        name: "",
        description: "",
        enabled: true,
        requestVariant: "default",
        assertions: [newAssertion()],
      };
}
