import type { EndpointConfig } from "@/lib/endpoints/types";
import { z } from "zod";
import {
  apiTestDataTableSchema,
  apiTestEnvironmentSchema,
} from "./data-definitions-schema";
import {
  resolveTemplateValue,
  type TemplateContext,
  type TemplateError,
} from "./template-resolver";
import type {
  ApiTestCase,
  ApiTestDataRow,
  ApiTestDataTable,
  ApiTestEnvironment,
} from "./types";

export type DataDrivenAdapterInput = {
  backendId: string;
  testCase: ApiTestCase;
  endpoint: EndpointConfig;
  environment: ApiTestEnvironment;
  table?: ApiTestDataTable;
  runtimeSecrets: Readonly<Record<string, string>>;
};

export type DataDrivenIteration = {
  id: string;
  rowId?: string;
  endpoint: EndpointConfig;
  testCase: ApiTestCase;
};

export type DataDrivenAdapterResult =
  | { ok: true; iterations: DataDrivenIteration[]; redactionValues: string[] }
  | { ok: false; errors: TemplateError[] };

const adapterInputSchema = z.object({
  backendId: z.string().min(1),
  testCase: z.object({
    id: z.string().min(1),
    endpointId: z.string().min(1),
    name: z.string(),
    enabled: z.boolean(),
    requestVariant: z.enum(["default", "without-auth", "missing-required", "invalid-types"]),
    description: z.string().optional(),
    assertions: z.array(z.object({
      id: z.string().min(1),
      kind: z.enum([
        "status-equals",
        "status-in",
        "response-time-under",
        "header-exists",
        "header-equals",
        "body-path-exists",
        "body-path-equals",
        "body-path-type",
        "body-schema",
      ]),
      label: z.string(),
      enabled: z.boolean(),
      path: z.string().optional(),
      expected: z.unknown().optional(),
    })),
    source: z.enum(["manual", "generated", "openapi"]),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  }),
  endpoint: z.object({
    id: z.string().min(1),
    backendId: z.string().min(1).optional(),
    name: z.string(),
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]),
    url: z.string(),
    body: z.string(),
    pathParams: z.record(z.string(), z.string()).optional(),
    queryParams: z.array(z.object({
      name: z.string(),
      value: z.string(),
      required: z.boolean(),
      enabled: z.boolean(),
      style: z.string().optional(),
      explode: z.boolean().optional(),
    })).optional(),
    headers: z.record(z.string(), z.string()).optional(),
    requestContentType: z.string().optional(),
    responseDefinitions: z.array(z.object({
      status: z.string(),
      description: z.string(),
      contentType: z.string().optional(),
      example: z.string().optional(),
    })).optional(),
    importMeta: z.object({
      sourceId: z.string(),
      sourceTitle: z.string(),
      sourceHash: z.string(),
      operationKey: z.string(),
      baselineHash: z.string(),
      importedAt: z.string(),
    }).optional(),
  }),
  environment: apiTestEnvironmentSchema,
  table: apiTestDataTableSchema.optional(),
  runtimeSecrets: z.record(z.string(), z.string()),
});

function variables(environment: ApiTestEnvironment): Record<string, string> {
  return Object.fromEntries(environment.variables.map((item) => [item.name, item.value]));
}

function secrets(
  environment: ApiTestEnvironment,
  runtime: Readonly<Record<string, string>>
): Record<string, string> {
  return Object.fromEntries(environment.secretReferences.flatMap((item) => {
    const value = runtime[item.reference];
    return value === undefined ? [] : [[item.name, value]];
  }));
}

function resolveEndpoint(
  endpoint: EndpointConfig,
  context: TemplateContext
): ReturnType<typeof resolveTemplateValue> {
  return resolveTemplateValue(endpoint, context);
}

function resolveCase(
  testCase: ApiTestCase,
  context: TemplateContext
): ReturnType<typeof resolveTemplateValue> {
  return resolveTemplateValue(testCase, context);
}

function referencedSecretErrors(
  environment: ApiTestEnvironment,
  runtime: Readonly<Record<string, string>>,
  testCase: ApiTestCase,
  endpoint: EndpointConfig
): TemplateError[] {
  const joined = JSON.stringify([testCase, endpoint]);
  return environment.secretReferences.flatMap((item) =>
    joined.includes(`{{secret.${item.name}}}`) && runtime[item.reference] === undefined
      ? [{
          expression: `secret.${item.name}`,
          message: `Missing runtime secret for reference: ${item.reference}`,
        }]
      : []
  );
}

function enabledRows(table?: ApiTestDataTable): Array<ApiTestDataRow | undefined> {
  if (!table) return [undefined];
  return table.rows.filter((row) => row.enabled);
}

export function buildDataDrivenIterations(
  input: DataDrivenAdapterInput
): DataDrivenAdapterResult {
  const parsed = adapterInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      errors: [{ expression: "input", message: "Data-driven adapter input is invalid" }],
    };
  }
  const validated = parsed.data;
  if (validated.testCase.endpointId !== validated.endpoint.id) {
    return {
      ok: false,
      errors: [{ expression: "endpoint", message: "Test case and endpoint IDs do not match" }],
    };
  }
  if (
    validated.environment.backendId !== validated.backendId ||
    validated.endpoint.backendId !== undefined && validated.endpoint.backendId !== validated.backendId ||
    validated.table && validated.table.backendId !== validated.backendId
  ) {
    return {
      ok: false,
      errors: [{ expression: "backend", message: "Data-driven inputs belong to different backends" }],
    };
  }

  const missingSecrets = referencedSecretErrors(
    validated.environment,
    validated.runtimeSecrets,
    validated.testCase,
    validated.endpoint
  );
  if (missingSecrets.length > 0) return { ok: false, errors: missingSecrets };

  const iterations: DataDrivenIteration[] = [];
  const errors: TemplateError[] = [];
  const redactionValues = new Set<string>();
  for (const row of enabledRows(validated.table)) {
    const context: TemplateContext = {
      environment: variables(validated.environment),
      data: row?.values ?? {},
      secrets: secrets(validated.environment, validated.runtimeSecrets),
    };
    const endpoint = resolveEndpoint(validated.endpoint, context);
    const testCase = resolveCase(validated.testCase, context);
    if (!endpoint.ok || !testCase.ok) {
      if (!endpoint.ok) errors.push(...endpoint.errors);
      if (!testCase.ok) errors.push(...testCase.errors);
      continue;
    }
    endpoint.secretValues.forEach((value) => redactionValues.add(value));
    testCase.secretValues.forEach((value) => redactionValues.add(value));
    iterations.push({
      id: row && validated.table
        ? `${validated.testCase.id}:${validated.table.id}:${row.id}`
        : validated.testCase.id,
      ...(row ? { rowId: row.id } : {}),
      endpoint: endpoint.value as EndpointConfig,
      testCase: testCase.value as ApiTestCase,
    });
  }
  if (errors.length > 0) {
    const unique = new Map(errors.map((error) => [error.expression, error]));
    return { ok: false, errors: [...unique.values()] };
  }
  return { ok: true, iterations, redactionValues: [...redactionValues] };
}
