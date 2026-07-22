export type AssertionKind =
  | "status-equals"
  | "status-in"
  | "response-time-under"
  | "header-exists"
  | "header-equals"
  | "body-path-exists"
  | "body-path-equals"
  | "body-path-type"
  | "body-schema";

export type ApiAssertion = {
  id: string;
  kind: AssertionKind;
  label: string;
  enabled: boolean;
  path?: string;
  expected?: unknown;
};

export type RequestVariant =
  | "default"
  | "without-auth"
  | "missing-required"
  | "invalid-types";

export type ApiTestCase = {
  id: string;
  endpointId: string;
  name: string;
  description?: string;
  enabled: boolean;
  requestVariant: RequestVariant;
  assertions: ApiAssertion[];
  source: "manual" | "generated" | "openapi";
  createdAt: string;
  updatedAt: string;
};

export type ApiTestSuite = {
  id: string;
  backendId: string;
  name: string;
  description?: string;
  testCaseIds: string[];
  stopOnFailure: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AssertionResult = {
  assertionId: string;
  label: string;
  kind: AssertionKind;
  passed: boolean;
  expected?: unknown;
  actual?: unknown;
  message: string;
};

export type TestRequestRecord = {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
};

export type TestResponseRecord = {
  status: number;
  headers: Record<string, string>;
  body: unknown;
  durationMs: number;
};

export type TestCaseRunResult = {
  id: string;
  testCaseId: string;
  endpointId: string;
  testCaseName: string;
  status: "passed" | "failed" | "error" | "skipped";
  startedAt: string;
  completedAt: string;
  durationMs: number;
  request?: TestRequestRecord;
  response?: TestResponseRecord;
  assertionResults: AssertionResult[];
  error?: string;
};

export type ApiTestRun = {
  id: string;
  suiteId?: string;
  backendId: string;
  name: string;
  trigger: "manual" | "scheduled" | "ci";
  status: "queued" | "running" | "passed" | "failed" | "canceled";
  startedAt: string;
  completedAt?: string;
  durationMs?: number;
  total: number;
  passed: number;
  failed: number;
  errors: number;
  skipped: number;
  results: TestCaseRunResult[];
};

export type TestExecutionInput = {
  testCase: ApiTestCase;
  endpointId: string;
};
