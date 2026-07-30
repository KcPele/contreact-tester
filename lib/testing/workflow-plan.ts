import type { EndpointConfig } from "@/lib/endpoints/types";
import type { RuntimeVariableContext } from "./extraction";
import { resolveTemplateValue, type TemplateContext } from "./template-resolver";
import type {
  ApiTestCase,
  ApiTestDataRow,
  ApiTestDataTable,
  ApiTestEnvironment,
} from "./types";
import {
  workflowDefinitionSchema,
  type ApiTestWorkflowDefinition,
} from "./workflow-definitions";
import type { RunTestWorkflowInput, WorkflowCase, WorkflowIteration } from "./workflow";
import type { ContractTestCase } from "./contract-types";

export type WorkflowPlanInput = {
  backendId: string;
  defaultBackendId?: string;
  workflow: ApiTestWorkflowDefinition;
  testCases: readonly ApiTestCase[];
  endpoints: readonly EndpointConfig[];
  environments: readonly ApiTestEnvironment[];
  dataTables: readonly ApiTestDataTable[];
  activeEnvironmentId?: string;
  runtimeSecrets: Readonly<Record<string, string>>;
  /** Available to contract steps; absent when the workspace has no contracts. */
  contractTestCases?: readonly ContractTestCase[];
};

export type WorkflowExecutionDescriptor = {
  id: string;
  testCase: ApiTestCase;
  endpoint: EndpointConfig;
  environment: Readonly<Record<string, string>>;
  data: Readonly<Record<string, string>>;
  secrets: Readonly<Record<string, string>>;
};

export type WorkflowPlanResult =
  | {
      ok: true;
      input: RunTestWorkflowInput;
      executions: WorkflowExecutionDescriptor[];
      redactionValues: string[];
    }
  | { ok: false; errors: string[] };

function namedVariables(environment?: ApiTestEnvironment): Record<string, string> {
  return Object.fromEntries(environment?.variables.map((item) => [item.name, item.value]) ?? []);
}

function namedSecrets(
  environment: ApiTestEnvironment | undefined,
  runtime: Readonly<Record<string, string>>
): Record<string, string> {
  return Object.fromEntries(environment?.secretReferences.flatMap((item) => {
    const value = runtime[item.reference];
    return value === undefined ? [] : [[item.name, value]];
  }) ?? []);
}

function referencedScopes(value: unknown): Set<string> {
  const scopes = new Set<string>();
  const text = JSON.stringify(value);
  for (const match of text.matchAll(/\{\{\s*(env|data|secret|runtime)\./g)) scopes.add(match[1]);
  return scopes;
}

function referencedSecretNames(value: unknown): Set<string> {
  return new Set(
    [...JSON.stringify(value).matchAll(/\{\{\s*secret\.([A-Za-z_][\w.-]*)\s*\}\}/g)]
      .map((match) => match[1])
  );
}

function selectedEnvironment(input: WorkflowPlanInput): ApiTestEnvironment | undefined {
  const id = input.workflow.environmentId ?? input.activeEnvironmentId;
  return id ? input.environments.find((item) => item.id === id) : undefined;
}

function enabledRows(table?: ApiTestDataTable): Array<ApiTestDataRow | undefined> {
  return table ? table.rows.filter((row) => row.enabled) : [undefined];
}

export function buildWorkflowPlan(raw: WorkflowPlanInput): WorkflowPlanResult {
  const parsed = workflowDefinitionSchema.safeParse(raw.workflow);
  if (!parsed.success) return { ok: false, errors: [parsed.error.issues[0]?.message ?? "Workflow is invalid"] };
  const workflow = parsed.data;
  if (workflow.backendId !== raw.backendId) return { ok: false, errors: ["Workflow belongs to another backend"] };
  if (!workflow.enabled) return { ok: false, errors: ["Workflow is disabled"] };

  const environment = selectedEnvironment(raw);
  const selectedEnvironmentId = workflow.environmentId ?? raw.activeEnvironmentId;
  if (selectedEnvironmentId && (!environment || environment.backendId !== raw.backendId)) {
    return { ok: false, errors: ["The selected environment is missing or belongs to another backend"] };
  }
  const table = workflow.dataTableId
    ? raw.dataTables.find((item) => item.id === workflow.dataTableId)
    : undefined;
  if (workflow.dataTableId && (!table || table.backendId !== raw.backendId)) {
    return { ok: false, errors: ["The selected data table is missing or belongs to another backend"] };
  }
  const rows = enabledRows(table);
  if (rows.length === 0) return { ok: false, errors: ["The selected data table has no enabled rows"] };

  const caseById = new Map(raw.testCases.map((item) => [item.id, item]));
  const endpointById = new Map(raw.endpoints.map((item) => [item.id, item]));
  const stepSources: Array<{ step: typeof workflow.steps[number]; testCase: ApiTestCase; endpoint: EndpointConfig }> = [];
  const errors: string[] = [];
  const contractCaseById = new Map((raw.contractTestCases ?? []).map((item) => [item.id, item]));
  const contractSteps: Array<{
    step: typeof workflow.steps[number];
    contractCase: ContractTestCase;
  }> = [];

  for (const step of workflow.steps) {
    if (step.kind === "contract") {
      const contractCase = contractCaseById.get(step.testCaseId);
      if (!contractCase) {
        errors.push(`Workflow step ${step.id} references a missing contract test case`);
        continue;
      }
      if (!step.contractId) {
        errors.push(`Workflow step ${step.id} does not name a contract`);
        continue;
      }
      contractSteps.push({ step, contractCase });
      continue;
    }
    const testCase = caseById.get(step.testCaseId);
    if (!testCase) {
      errors.push(`Workflow step ${step.id} references a missing test case`);
      continue;
    }
    const endpoint = endpointById.get(testCase.endpointId);
    if (!endpoint) {
      errors.push(`Test “${testCase.name}” references a missing endpoint`);
      continue;
    }
    const endpointBackend = endpoint.backendId ?? raw.defaultBackendId ?? raw.backendId;
    if (endpointBackend !== raw.backendId) {
      errors.push(`Test “${testCase.name}” references an endpoint from another backend`);
      continue;
    }
    stepSources.push({ step, testCase, endpoint });
  }
  if (errors.length > 0) return { ok: false, errors };

  const templated = stepSources
    .filter(({ step }) => step.enabled)
    .flatMap(({ testCase, endpoint }) => [testCase, endpoint]);
  const scopes = referencedScopes(templated);
  for (const { step } of stepSources.filter(({ step }) => step.enabled)) {
    for (const condition of step.conditions) {
      if (condition.source === "environment") scopes.add("env");
      if (condition.source === "data") scopes.add("data");
    }
  }
  if (!environment && (scopes.has("env") || scopes.has("secret"))) {
    return { ok: false, errors: ["Choose an environment before running this workflow"] };
  }
  if (!table && scopes.has("data")) {
    return { ok: false, errors: ["Choose a data table before running this workflow"] };
  }
  const secretNames = referencedSecretNames(templated);
  const secrets = namedSecrets(environment, raw.runtimeSecrets);
  for (const name of secretNames) {
    const reference = environment?.secretReferences.find((item) => item.name === name);
    if (!reference) errors.push(`Secret reference ${name} is not defined by the environment`);
    else if (raw.runtimeSecrets[reference.reference] === undefined) {
      errors.push(`Missing runtime secret for reference: ${reference.reference}`);
    }
  }
  if (errors.length > 0) return { ok: false, errors };

  const environmentValues = namedVariables(environment);
  const executions: WorkflowExecutionDescriptor[] = [];
  const iterations: WorkflowIteration[] = rows.map((row) => {
    const iterationId = row && table ? `${workflow.id}:${table.id}:${row.id}` : workflow.id;
    const data = row?.values ?? {};
    return {
      id: iterationId,
      ...(row ? { rowId: row.id } : {}),
      environment: environmentValues,
      data,
      cases: workflow.steps.flatMap((step): WorkflowCase[] => {
        const common = {
          stepId: step.id,
          phase: step.phase,
          enabled: step.enabled,
          safeAfterCancellation: step.safeAfterCancellation,
          conditions: step.conditions,
        };

        const contract = contractSteps.find((entry) => entry.step.id === step.id);
        if (contract) {
          return [{
            ...common,
            kind: "contract" as const,
            contractId: step.contractId!,
            contractCase: contract.contractCase,
            ...(step.contractExtractions ? { extractions: step.contractExtractions } : {}),
          }];
        }

        const source = stepSources.find((entry) => entry.step.id === step.id);
        if (!source) return [];
        const executionId = `${iterationId}:${step.id}`;
        executions.push({
          id: executionId,
          testCase: source.testCase,
          endpoint: source.endpoint,
          environment: environmentValues,
          data,
          secrets,
        });
        if (step.kind === "poll" && step.poll) {
          return [{
            ...common,
            executionId,
            extractions: step.extractions,
            testCase: source.testCase,
            kind: "poll",
            timeoutMs: step.poll.timeoutMs,
            intervalMs: step.poll.intervalMs,
          }];
        }
        return [{
          ...common,
          executionId,
          extractions: step.extractions,
          testCase: source.testCase,
        }];
      }),
    };
  });
  return {
    ok: true,
    input: {
      backendId: raw.backendId,
      workflowId: workflow.id,
      environmentId: environment?.id,
      dataTableId: table?.id,
      name: workflow.name,
      trigger: "manual",
      stopOnFailure: workflow.stopOnFailure,
      iterations,
    },
    executions,
    redactionValues: [...new Set(Object.values(secrets).filter(Boolean))],
  };
}

export function materializeWorkflowExecution(
  descriptor: WorkflowExecutionDescriptor,
  variables: RuntimeVariableContext
):
  | { ok: true; testCase: ApiTestCase; endpoint: EndpointConfig; redactionValues: string[] }
  | { ok: false; errors: string[] } {
  const runtime = Object.fromEntries(Object.entries(variables).map(([name, item]) => [name, item.value]));
  const context: TemplateContext = {
    environment: descriptor.environment,
    data: descriptor.data,
    secrets: descriptor.secrets,
    runtime,
  };
  const testCase = resolveTemplateValue(descriptor.testCase, context);
  const endpoint = resolveTemplateValue(descriptor.endpoint, context);
  if (!testCase.ok || !endpoint.ok) {
    return {
      ok: false,
      errors: [
        ...(!testCase.ok ? testCase.errors.map((item) => item.message) : []),
        ...(!endpoint.ok ? endpoint.errors.map((item) => item.message) : []),
      ],
    };
  }
  const runtimeSecrets = Object.values(variables).flatMap((item) => item.secret ? [String(item.value)] : []);
  return {
    ok: true,
    testCase: testCase.value as ApiTestCase,
    endpoint: endpoint.value as EndpointConfig,
    redactionValues: [...new Set([
      ...Object.values(descriptor.secrets),
      ...runtimeSecrets,
      ...testCase.secretValues,
      ...endpoint.secretValues,
    ].filter(Boolean))],
  };
}
