import { z } from "zod";
import { aiProposedTestCaseSchema } from "./test-drafts";

export const SUPERVISED_AGENT_TOOL_VERSION = "1.0.0";

const id = z.string().trim().min(1).max(128);
const method = z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);

export const listEndpointsArgsSchema = z.strictObject({
  backendId: id,
  method: method.nullable(),
});

export const getEndpointContractArgsSchema = z.strictObject({
  backendId: id,
  endpointId: id,
});

export const listTestsArgsSchema = z.strictObject({
  backendId: id,
  endpointId: id.nullable(),
});

export const listSuitesArgsSchema = z.strictObject({ backendId: id });

export const draftTestCasesArgsSchema = z.strictObject({
  backendId: id,
  endpointId: id,
  cases: z.array(aiProposedTestCaseSchema).min(1).max(6),
});

export const runTestCasesArgsSchema = z.strictObject({
  backendId: id,
  suiteId: id.nullable(),
  targets: z.array(z.strictObject({
    testCaseId: id,
    endpointId: id,
    method,
  })).min(1).max(12),
  maxRequests: z.number().int().min(1).max(24),
}).superRefine((run, context) => {
  if (run.maxRequests < run.targets.length) {
    context.addIssue({
      code: "custom",
      message: "Request ceiling cannot be lower than the number of concrete targets.",
      path: ["maxRequests"],
    });
  }
  const testIds = run.targets.map((target) => target.testCaseId);
  if (new Set(testIds).size !== testIds.length) {
    context.addIssue({
      code: "custom",
      message: "Concrete run targets must reference unique test cases.",
      path: ["targets"],
    });
  }
});

export const getRunResultsArgsSchema = z.strictObject({
  backendId: id,
  runId: id,
});

export const explainFailuresArgsSchema = z.strictObject({
  backendId: id,
  runId: id,
  caseResultIds: z.array(id).min(1).max(12),
});

export const supervisedAgentToolSchemas = {
  list_endpoints: listEndpointsArgsSchema,
  get_endpoint_contract: getEndpointContractArgsSchema,
  list_tests: listTestsArgsSchema,
  list_suites: listSuitesArgsSchema,
  draft_test_cases: draftTestCasesArgsSchema,
  run_test_cases: runTestCasesArgsSchema,
  get_run_results: getRunResultsArgsSchema,
  explain_failures: explainFailuresArgsSchema,
} as const;

export type SupervisedAgentToolName = keyof typeof supervisedAgentToolSchemas;
export type SupervisedAgentToolArguments = {
  [Name in SupervisedAgentToolName]: z.infer<(typeof supervisedAgentToolSchemas)[Name]>;
};

const DESCRIPTIONS: Record<SupervisedAgentToolName, string> = {
  list_endpoints: "List bounded, sanitized endpoint summaries within the active backend.",
  get_endpoint_contract: "Read one sanitized endpoint contract within the active backend.",
  list_tests: "List bounded test summaries within the active backend.",
  list_suites: "List bounded suite summaries within the active backend.",
  draft_test_cases: "Propose bounded test drafts for human review; never persists or executes them.",
  run_test_cases: "Request a bounded deterministic run through the supervised executor.",
  get_run_results: "Read a redacted deterministic run summary and bounded evidence.",
  explain_failures: "Request an explanation based only on selected redacted failure evidence.",
};

export function supervisedAgentToolDefinitions() {
  return Object.entries(supervisedAgentToolSchemas).map(([name, schema]) => ({
    name: name as SupervisedAgentToolName,
    description: `${DESCRIPTIONS[name as SupervisedAgentToolName]} Contract version ${SUPERVISED_AGENT_TOOL_VERSION}.`,
    parameters: z.toJSONSchema(schema, { target: "draft-2020-12" }) as Record<string, unknown>,
  }));
}
