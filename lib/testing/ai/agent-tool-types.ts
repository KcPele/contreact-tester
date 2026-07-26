import type { AiProposedTestCase } from "@/lib/ai/schemas/test-drafts";
import type {
  SupervisedAgentToolArguments,
  SupervisedAgentToolName,
} from "@/lib/ai/schemas/supervised-agent-tools";

export type SafeEndpointSummary = {
  endpointId: string;
  method: string;
  path: string;
  summary: string;
  destructive: boolean;
};

export type SafeEndpointContract = SafeEndpointSummary & {
  parameters: Array<{ name: string; location: "path" | "query"; required: boolean }>;
  responseStatuses: string[];
  authenticationRequired: boolean;
};

export type SafeTestSummary = {
  testCaseId: string;
  endpointId: string;
  name: string;
  enabled: boolean;
  source: "manual" | "generated" | "openapi";
};

export type SafeSuiteSummary = {
  suiteId: string;
  name: string;
  enabledTestCount: number;
};

export type ReviewOnlyDrafts = {
  draftOnly: true;
  requiresReview: true;
  endpointId: string;
  cases: AiProposedTestCase[];
};

export type SafeRunSummary = {
  runId: string;
  status: "queued" | "running" | "passed" | "failed" | "canceled";
  total: number;
  passed: number;
  failed: number;
  errors: number;
  skipped: number;
  durationMs: number | null;
  requestsMade: number;
};

export type SafeRunEvidence = SafeRunSummary & {
  cases: Array<{
    caseResultId: string;
    testCaseId: string;
    endpointId: string;
    status: "passed" | "failed" | "error" | "skipped";
    message: string;
    request: { method: string; path: string; body: unknown } | null;
    response: { status: number; body: unknown; durationMs: number } | null;
    assertions: Array<{
      label: string;
      passed: boolean;
      expected: unknown;
      actual: unknown;
      message: string;
    }>;
  }>;
};

export type SafeFailureExplanation = {
  summary: string;
  likelyCauses: string[];
  evidenceCaseResultIds: string[];
  recommendations: string[];
};

export type AgentToolResultByName = {
  list_endpoints: SafeEndpointSummary[];
  get_endpoint_contract: SafeEndpointContract;
  list_tests: SafeTestSummary[];
  list_suites: SafeSuiteSummary[];
  draft_test_cases: ReviewOnlyDrafts;
  run_test_cases: SafeRunSummary;
  get_run_results: SafeRunEvidence;
  explain_failures: SafeFailureExplanation;
};

export type AgentToolExecutionContext = {
  signal: AbortSignal;
  teamId: string;
  userId: string;
  deadlineAt?: number;
  executionGrant?: Readonly<{
    backendId: string;
    targets: readonly Readonly<{ testCaseId: string; endpointId: string; method: string }>[];
    maxRequests: number;
    deadlineAt?: number;
  }>;
};

export interface SupervisedAgentToolExecutor {
  /**
   * Trusted host adapter. Draft calls must remain non-persisting; run calls must
   * honor the frozen, policy-approved ID-only grant and AbortSignal.
   */
  execute<Name extends SupervisedAgentToolName>(
    name: Name,
    args: SupervisedAgentToolArguments[Name],
    context: AgentToolExecutionContext
  ): Promise<AgentToolResultByName[Name]>;
}
