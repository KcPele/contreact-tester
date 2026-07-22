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
  truncation?: {
    label?: ValueTruncation;
    expected?: ValueTruncation;
    actual?: ValueTruncation;
    message?: ValueTruncation;
  };
};

export type ValueTruncation = {
  originalBytes: number;
  storedBytes: number;
};

export type EvidenceTruncation = {
  method?: ValueTruncation;
  url?: ValueTruncation;
  body?: ValueTruncation;
  headers?: {
    originalCount: number;
    storedCount: number;
    omittedCount: number;
    truncatedValueNames: string[];
  };
};

export type TestRequestRecord = {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
  truncation?: EvidenceTruncation;
};

export type TestResponseRecord = {
  status: number;
  headers: Record<string, string>;
  body: unknown;
  durationMs: number;
  truncation?: EvidenceTruncation;
};

export type TestCaseRunResult = {
  id: string;
  testCaseId: string;
  endpointId: string;
  testCaseName: string;
  testCaseNameTruncation?: ValueTruncation;
  status: "passed" | "failed" | "error" | "skipped";
  startedAt: string;
  completedAt: string;
  durationMs: number;
  request?: TestRequestRecord;
  response?: TestResponseRecord;
  assertionResults: AssertionResult[];
  error?: string;
  errorCode?: "transport" | "timeout" | "canceled" | "configuration";
  errorTruncation?: ValueTruncation;
};

export type ApiTestRun = {
  id: string;
  suiteId?: string;
  backendId: string;
  name: string;
  nameTruncation?: ValueTruncation;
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
