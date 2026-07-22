import { z } from "zod";
import type { ApiTestSuite } from "@/lib/testing/types";
export {
  moveOrderedId as moveOrderedCase,
  toggleOrderedId as toggleOrderedCase,
} from "@/lib/testing/ordered-ids";

export type SuiteDraft = Pick<
  ApiTestSuite,
  "name" | "description" | "testCaseIds" | "stopOnFailure"
>;

export const suiteDraftSchema = z.object({
  name: z.string().trim().min(1, "Suite name is required.").max(120),
  description: z.string().max(500),
  testCaseIds: z.array(z.string()).min(1, "Select at least one test case."),
  stopOnFailure: z.boolean(),
}).superRefine((suite, context) => {
  if (new Set(suite.testCaseIds).size !== suite.testCaseIds.length) {
    context.addIssue({
      code: "custom",
      path: ["testCaseIds"],
      message: "A test case can appear only once in a suite.",
    });
  }
});

export function suiteDraft(suite?: ApiTestSuite): SuiteDraft {
  return suite
    ? {
        name: suite.name,
        description: suite.description ?? "",
        testCaseIds: [...suite.testCaseIds],
        stopOnFailure: suite.stopOnFailure,
      }
    : {
        name: "",
        description: "",
        testCaseIds: [],
        stopOnFailure: false,
      };
}
