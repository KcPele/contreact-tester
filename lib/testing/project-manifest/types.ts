import type { EndpointConfig, HttpMethod } from "@/lib/endpoints/types";
import type {
  ApiTestCase,
  ApiTestDataTable,
  ApiTestEnvironment,
  ApiTestSuite,
  JsonValue,
} from "../types";
import type { ApiTestWorkflowDefinition } from "../workflow-definitions";
import type { ContractTestCase, ContractTestSuite } from "../contract-types";
import type { QuarantineEntry } from "../quarantine";
import type { AggregateAssertion } from "../aggregate-assertions";

export const TESTING_PROJECT_SCHEMA_VERSION = 1 as const;

export type TestingProjectBackend = {
  id: string;
  name: string;
  /** Opaque environment/configuration key, never a URL or credential. */
  baseUrlReference: string;
};

export type PortableParameterDefinition = {
  name: string;
  location: "path" | "query" | "header" | "cookie";
  required: boolean;
  schema?: JsonValue | boolean;
};

export type PortableEndpointDefinition = {
  id: string;
  backendId: string;
  name: string;
  method: HttpMethod;
  /** URL pathname/template only; origin, credentials, query, and fragment are excluded. */
  path: string;
  requestContentType?: string;
  parameters: PortableParameterDefinition[];
  requestBody?: {
    required: boolean;
    contentType?: string;
    schema?: JsonValue | boolean;
  };
  responses: Array<{
    status: string;
    contentType?: string;
    schema?: JsonValue | boolean;
  }>;
};

export type PortableTestEnvironment = Omit<ApiTestEnvironment, "secretReferences"> & {
  /** Alias only. Provider/runtime locator and value are deliberately excluded. */
  secretReferences: Array<{ id: string; name: string }>;
};

/**
 * A contract a project's tests target.
 *
 * Address, chain and ABI are public on-chain facts, so they travel. The RPC
 * endpoint does not: it is an environment concern and often carries an API key,
 * so the manifest stores an opaque reference the runner resolves from the
 * environment — exactly as it does for a backend's base URL.
 */
export type PortableContractDefinition = {
  id: string;
  name: string;
  address: string;
  chainId: number;
  abi: JsonValue;
  rpcReference: string;
};

export type TestingProjectContent = {
  backend: TestingProjectBackend;
  endpoints: PortableEndpointDefinition[];
  testCases: ApiTestCase[];
  suites: ApiTestSuite[];
  workflows: ApiTestWorkflowDefinition[];
  environments: PortableTestEnvironment[];
  dataTables: ApiTestDataTable[];
  /** Absent in projects exported before contract testing existed. */
  contracts?: PortableContractDefinition[];
  contractTestCases?: ContractTestCase[];
  contractSuites?: ContractTestSuite[];
  /** Cases excluded from the gate. Committed so CI honours the same list. */
  quarantine?: QuarantineEntry[];
  /**
   * Run-level thresholds. They travel with the project for the same reason
   * quarantine does: the pipeline must gate on the criteria the team agreed on,
   * not on whatever the pipeline author remembered to pass on the command line.
   */
  aggregateAssertions?: AggregateAssertion[];
};

export type TestingProjectManifest = TestingProjectContent & {
  schemaVersion: typeof TESTING_PROJECT_SCHEMA_VERSION;
  generatedBy: {
    name: string;
    version: string;
    generatedAt: string;
  };
  contentDigest: string;
};

export type TestingProjectExportSnapshot = Omit<TestingProjectContent, "endpoints" | "environments"> & {
  endpoints: readonly EndpointConfig[];
  environments: readonly ApiTestEnvironment[];
};

export type TestingProjectSnapshot = TestingProjectContent;
export type TestingProjectEntityKind =
  | "endpoint" | "testCase" | "suite" | "workflow" | "environment" | "dataTable"
  | "contract" | "contractTestCase" | "contractSuite";
export type TestingProjectConflictPolicy = "skip" | "replace" | "rename";

export type TestingProjectImportAction = {
  entity: TestingProjectEntityKind;
  sourceId: string;
  targetId: string;
  action: "add" | "skip" | "replace" | "rename";
  reason?: string;
};

export type TestingProjectImportPreview = {
  schemaVersion: 1;
  backendId: string;
  contentDigest: string;
  baseSnapshotDigest: string;
  conflictPolicy: TestingProjectConflictPolicy;
  actions: TestingProjectImportAction[];
  nextSnapshot: TestingProjectSnapshot;
};

export type ManifestValidationError = { path: string; message: string };
export type ManifestValidationResult =
  | { ok: true; manifest: TestingProjectManifest }
  | { ok: false; errors: ManifestValidationError[] };

export type TestingProjectImportPlanResult =
  | { ok: true; preview: TestingProjectImportPreview }
  | { ok: false; errors: ManifestValidationError[] };
