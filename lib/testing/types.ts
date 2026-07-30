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

export type AdvancedAssertionKind =
  | "status-class"
  | "status-between"
  | "status-not"
  | "header-missing"
  | "header-contains"
  | "header-regex"
  | "content-type"
  | "cookie-exists"
  | "cookie-attribute"
  | "body-path-missing"
  | "body-path-not-equals"
  | "body-path-contains"
  | "string-prefix"
  | "string-suffix"
  | "string-regex"
  | "string-length"
  | "numeric-gt"
  | "numeric-gte"
  | "numeric-lt"
  | "numeric-lte"
  | "numeric-between"
  | "numeric-approx"
  | "array-length"
  | "array-contains"
  | "array-contains-all"
  | "array-set-equals"
  | "array-order-equals"
  | "array-unique"
  | "object-size"
  | "object-contains"
  | "date-valid"
  | "date-before"
  | "date-after"
  | "date-within-window"
  | "date-freshness"
  | "body-path-schema"
  | "payload-size";

export type AnyAssertionKind = AssertionKind | AdvancedAssertionKind;

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type JsonSchema = JsonObject | boolean;

export type BodyValueType =
  | "array"
  | "boolean"
  | "integer"
  | "null"
  | "number"
  | "object"
  | "string";

export type RegexFlags = "" | "i" | "m" | "u" | "im" | "iu" | "mu" | "imu";

export type SizeRangeConfig =
  | { path: string; min: number; max?: number }
  | { path: string; min?: number; max: number };

export type AssertionConfigMap = {
  "status-equals": { status: number };
  "status-in": { statuses: number[] };
  "response-time-under": { maxMs: number };
  "header-exists": { name: string };
  "header-equals": { name: string; value: string };
  "body-path-exists": { path: string };
  "body-path-equals": { path: string; value: JsonValue };
  "body-path-type": { path: string; valueType: BodyValueType };
  "body-schema": { schema: JsonSchema };
  "status-class": { class: 1 | 2 | 3 | 4 | 5 };
  "status-between": { min: number; max: number };
  "status-not": { statuses: number[] };
  "header-missing": { name: string };
  "header-contains": { name: string; value: string; caseSensitive?: boolean };
  "header-regex": { name: string; pattern: string; flags?: RegexFlags };
  "content-type": { mediaType: string };
  "cookie-exists": { name: string };
  "cookie-attribute":
    | { name: string; attribute: "httponly" | "secure"; value?: boolean }
    | {
      name: string;
      attribute: "domain" | "expires" | "max-age" | "path" | "samesite";
      value: string;
    };
  "body-path-missing": { path: string };
  "body-path-not-equals": { path: string; value: JsonValue };
  "body-path-contains": { path: string; value: JsonValue };
  "string-prefix": { path: string; value: string; caseSensitive?: boolean };
  "string-suffix": { path: string; value: string; caseSensitive?: boolean };
  "string-regex": { path: string; pattern: string; flags?: RegexFlags };
  "string-length": SizeRangeConfig;
  "numeric-gt": { path: string; value: number };
  "numeric-gte": { path: string; value: number };
  "numeric-lt": { path: string; value: number };
  "numeric-lte": { path: string; value: number };
  "numeric-between": {
    path: string;
    min: number;
    max: number;
    inclusiveMin?: boolean;
    inclusiveMax?: boolean;
  };
  "numeric-approx": { path: string; value: number; tolerance: number };
  "array-length": SizeRangeConfig;
  "array-contains": { path: string; value: JsonValue };
  "array-contains-all": { path: string; values: JsonValue[] };
  "array-set-equals": { path: string; values: JsonValue[] };
  "array-order-equals": { path: string; values: JsonValue[] };
  "array-unique": { path: string };
  "object-size": SizeRangeConfig;
  "object-contains": { path: string; value: JsonObject };
  "date-valid": { path: string };
  "date-before": { path: string; value: string | number };
  "date-after": { path: string; value: string | number };
  "date-within-window": { path: string; start: string | number; end: string | number };
  "date-freshness": { path: string; maxAgeMs: number; allowFutureMs?: number };
  "body-path-schema": { path: string; schema: JsonSchema };
  "payload-size":
    | { operator: "lt" | "lte" | "gt" | "gte"; value: number }
    | { operator: "between"; min: number; max: number };
};

export type DeclarativeApiAssertion = {
  [Kind in AnyAssertionKind]: {
    id: string;
    kind: Kind;
    label: string;
    enabled: boolean;
    config: AssertionConfigMap[Kind];
  };
}[AnyAssertionKind];

export type ApiAssertion = {
  id: string;
  kind: AssertionKind;
  label: string;
  enabled: boolean;
  path?: string;
  expected?: unknown;
};

export type AnyApiAssertion = ApiAssertion | DeclarativeApiAssertion;

export type RequestVariant =
  | "default"
  | "without-auth"
  | "missing-required"
  | "invalid-types";

export type RequestMutationKind =
  | "remove"
  | "set"
  | "null"
  | "empty"
  | "whitespace"
  | "wrong-type"
  | "invalid-format"
  | "outside-enum"
  | "below-min"
  | "above-max"
  | "pattern-mismatch"
  | "duplicate-array"
  | "additional-property";

export type RequestMutationTarget =
  | { location: "path" | "header" | "cookie"; name: string }
  | {
      location: "query";
      name: string;
      /** Zero-based duplicate occurrence. Omit to target all matching values. */
      occurrence?: number;
    }
  | { location: "body"; path: Array<string | number> }
  | { location: "method" }
  | { location: "content-type" };

type RequestMutationBase = {
  id: string;
  target: RequestMutationTarget;
};

export type RequestMutation =
  | (RequestMutationBase & { kind: "set"; value: JsonValue })
  | (RequestMutationBase & {
      kind: "additional-property";
      property: string;
      value: JsonValue;
    })
  | (RequestMutationBase & {
      kind: Exclude<RequestMutationKind, "set" | "additional-property">;
    });

export type RequestMutationSafePolicy = {
  methodProbe?: {
    allowedMethods: Array<"GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS">;
  };
  contentTypeProbe?: { allowedMediaTypes: string[] };
};

export type RequestMutationPlan = {
  version: 1;
  mutations: RequestMutation[];
  safePolicy?: RequestMutationSafePolicy;
};

export type ApiTestCase<Assertion extends AnyApiAssertion = AnyApiAssertion> = {
  id: string;
  endpointId: string;
  name: string;
  description?: string;
  enabled: boolean;
  requestVariant: RequestVariant;
  /** Ordered structural mutations; absent legacy cases retain requestVariant semantics. */
  requestMutationPlan?: RequestMutationPlan;
  assertions: Assertion[];
  source: "manual" | "generated" | "openapi";
  createdAt: string;
  updatedAt: string;
};

export type ExecutableApiTestCase = ApiTestCase<AnyApiAssertion>;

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
  kind:
    | AnyAssertionKind
    | import("./contract-types").ContractAssertionKind
    // Result-only: invariants are authored on a suite, not on a single case,
    // so they are never part of the authorable assertion union.
    | "contract-invariant";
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
  /** Raw response payload size when the executor can provide it exactly. */
  bodyBytes?: number;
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
  /** Chain-side evidence when the case targeted a contract. */
  contract?: import("./contract-types").ContractRunEvidence;
  assertionResults: AssertionResult[];
  attemptCount?: number;
  attempts?: TestAttemptRecord[];
  phase?: WorkflowPhase;
  stepId?: string;
  iterationId?: string;
  dataRowId?: string;
  extractionResults?: StoredExtractionResult[];
  error?: string;
  errorCode?:
    | "transport"
    | "timeout"
    | "canceled"
    | "configuration"
    | "extraction";
  errorTruncation?: ValueTruncation;
};

export type WorkflowPhase = "setup" | "test" | "teardown";

export type TestAttemptRecord = {
  attempt: number;
  outcome: "response" | "transport-error" | "timeout" | "canceled";
  startedAt: string;
  completedAt: string;
  durationMs: number;
  statusCode?: number;
  error?: string;
  errorTruncation?: ValueTruncation;
};

export type StoredExtractionResult = {
  success: boolean;
  extractionId: string;
  variable: string;
  source: string;
  secret?: boolean;
  value?: unknown;
  valueTruncation?: ValueTruncation;
  code?: "missing" | "type" | "invalid-path" | "invalid-variable";
  message?: string;
};

export type ApiTestRun = {
  id: string;
  suiteId?: string;
  workflowId?: string;
  environmentId?: string;
  dataTableId?: string;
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
  testCase: ExecutableApiTestCase;
  endpointId: string;
};

export type EnvironmentVariable = {
  id: string;
  name: string;
  value: string;
};

export type SecretReference = {
  id: string;
  name: string;
  source: "runtime" | "backend-token";
  reference: string;
};

export type ApiTestEnvironment = {
  id: string;
  backendId: string;
  name: string;
  variables: EnvironmentVariable[];
  secretReferences: SecretReference[];
  createdAt: string;
  updatedAt: string;
};

export type ApiTestDataRow = {
  id: string;
  enabled: boolean;
  values: Record<string, string>;
};

export type ApiTestDataTable = {
  id: string;
  backendId: string;
  name: string;
  columns: string[];
  rows: ApiTestDataRow[];
  createdAt: string;
  updatedAt: string;
};
