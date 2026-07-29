import type { EndpointConfig, HttpMethod } from "@/lib/endpoints/types";
import type {
  ApiTestCase,
  ApiTestDataTable,
  ApiTestEnvironment,
  ApiTestSuite,
  JsonValue,
} from "../types";
import type { ApiTestWorkflowDefinition } from "../workflow-definitions";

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

export type TestingProjectContent = {
  backend: TestingProjectBackend;
  endpoints: PortableEndpointDefinition[];
  testCases: ApiTestCase[];
  suites: ApiTestSuite[];
  workflows: ApiTestWorkflowDefinition[];
  environments: PortableTestEnvironment[];
  dataTables: ApiTestDataTable[];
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
  | "endpoint" | "testCase" | "suite" | "workflow" | "environment" | "dataTable";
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
