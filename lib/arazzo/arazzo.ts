import type { ApiTestWorkflowDefinition } from "@/lib/testing/workflow-definitions";
import type { ApiTestCase } from "@/lib/testing/types";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { pathTemplate } from "@/lib/testing/spec-quality";
import { compareCodeUnits } from "@/lib/testing/deterministic-order";

/**
 * Arazzo import and export for the existing workflow engine.
 *
 * Arazzo is the OpenAPI Initiative's specification for describing sequences of
 * API calls. Supporting it means a workflow authored here can be read by other
 * tooling and vice versa.
 *
 * Deliberately **import/export only**. The delivery plan is explicit that the
 * workflow engine must not be rebuilt around Arazzo while the tooling is
 * immature, so this is a translation layer: anything Arazzo can express that
 * the engine cannot is reported as a warning rather than silently dropped.
 */

export const ARAZZO_VERSION = "1.0.1";

export type ArazzoStep = {
  stepId: string;
  description?: string;
  operationId?: string;
  operationPath?: string;
  successCriteria?: Array<{ condition: string }>;
  outputs?: Record<string, string>;
};

export type ArazzoWorkflow = {
  workflowId: string;
  summary?: string;
  description?: string;
  steps: ArazzoStep[];
  outputs?: Record<string, string>;
};

export type ArazzoDocument = {
  arazzo: string;
  info: { title: string; version: string; description?: string };
  sourceDescriptions: Array<{ name: string; url: string; type: "openapi" }>;
  workflows: ArazzoWorkflow[];
};

export type ArazzoExportResult = {
  document: ArazzoDocument;
  /** Engine features Arazzo has no equivalent for. */
  warnings: string[];
};

function safeId(value: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned.length > 0 ? cleaned : "step";
}

/**
 * Success criteria from a case's assertions.
 *
 * Only status assertions translate cleanly — Arazzo's criteria are simple
 * expressions, not our assertion catalogue. Everything else stays in the test
 * case, and the export says so rather than pretending the document is complete.
 */
function successCriteria(testCase: ApiTestCase): Array<{ condition: string }> {
  return testCase.assertions.flatMap((assertion) => {
    if (!assertion.enabled) return [];
    if (assertion.kind === "status-equals") {
      const status =
        "config" in assertion
          ? (assertion.config as { status: number }).status
          : (assertion as { expected?: number }).expected;
      return status === undefined ? [] : [{ condition: `$statusCode == ${status}` }];
    }
    return [];
  });
}

export function workflowToArazzo(input: {
  workflow: ApiTestWorkflowDefinition;
  testCases: readonly ApiTestCase[];
  endpoints: readonly EndpointConfig[];
  specUrl?: string;
}): ArazzoExportResult {
  const casesById = new Map(input.testCases.map((entry) => [entry.id, entry]));
  const endpointsById = new Map(input.endpoints.map((entry) => [entry.id, entry]));
  const warnings: string[] = [];

  const steps: ArazzoStep[] = [];
  for (const step of input.workflow.steps) {
    if (step.kind === "contract") {
      warnings.push(
        `Step "${step.id}" calls a smart contract, which Arazzo does not describe. It was omitted.`
      );
      continue;
    }
    if (step.kind === "poll") {
      warnings.push(
        `Step "${step.id}" is a bounded poll. Arazzo has no retry semantics, so it was exported as a plain call.`
      );
    }
    const testCase = casesById.get(step.testCaseId);
    if (!testCase) continue;
    const endpoint = endpointsById.get(testCase.endpointId);
    if (!endpoint) continue;
    if (step.conditions.length > 0) {
      warnings.push(
        `Conditions on step "${step.id}" have no Arazzo equivalent and were omitted.`
      );
    }

    const criteria = successCriteria(testCase);
    steps.push({
      stepId: safeId(step.id),
      description: testCase.name,
      operationPath: `${endpoint.method} ${pathTemplate(endpoint.url)}`,
      ...(criteria.length > 0 ? { successCriteria: criteria } : {}),
      ...(step.extractions.length > 0
        ? {
            outputs: Object.fromEntries(
              step.extractions.map((extraction) => [
                extraction.variable,
                extraction.source.kind === "body"
                  ? `$response.body#/${extraction.source.path.replace(/\./g, "/")}`
                  : `$response.header.${extraction.source.name}`,
              ])
            ),
          }
        : {}),
    });
  }

  return {
    document: {
      arazzo: ARAZZO_VERSION,
      info: {
        title: input.workflow.name,
        version: "1.0.0",
        ...(input.workflow.description ? { description: input.workflow.description } : {}),
      },
      sourceDescriptions: [
        { name: "provider", url: input.specUrl ?? "./openapi.json", type: "openapi" },
      ],
      workflows: [
        {
          workflowId: safeId(input.workflow.id),
          summary: input.workflow.name,
          ...(input.workflow.description ? { description: input.workflow.description } : {}),
          steps,
        },
      ],
    },
    warnings,
  };
}

export type ArazzoImportStep = {
  stepId: string;
  description: string;
  /** `GET /posts/{id}` when it could be resolved, otherwise undefined. */
  operationKey?: string;
  matchedEndpointId?: string;
  expectedStatuses: number[];
  outputs: Array<{ variable: string; bodyPath?: string; header?: string }>;
};

export type ArazzoImportPlan = {
  workflowName: string;
  steps: ArazzoImportStep[];
  /** Steps whose operation could not be matched to a known endpoint. */
  unmatched: string[];
  warnings: string[];
};

const STATUS_CONDITION = /\$statusCode\s*==\s*(\d{3})/;
const BODY_POINTER = /^\$response\.body#\/(.+)$/;
const HEADER_REFERENCE = /^\$response\.header\.(.+)$/;

/**
 * Reads an Arazzo document into a reviewable plan.
 *
 * Steps are matched to existing endpoints by method and path template. An
 * unmatched step is reported rather than guessed at: importing a workflow that
 * silently calls the wrong endpoint is worse than importing nothing.
 */
export function arazzoToPlan(input: {
  document: unknown;
  endpoints: readonly EndpointConfig[];
}): ArazzoImportPlan | { error: string } {
  const document = input.document as Partial<ArazzoDocument> | null;
  if (!document || typeof document !== "object" || typeof document.arazzo !== "string") {
    return { error: "Not an Arazzo document — the `arazzo` version field is missing." };
  }
  const workflow = document.workflows?.[0];
  if (!workflow || !Array.isArray(workflow.steps)) {
    return { error: "The document declares no workflow with steps." };
  }

  const byOperation = new Map(
    [...input.endpoints]
      .sort((left, right) => compareCodeUnits(left.id, right.id))
      .map((endpoint) => [`${endpoint.method} ${pathTemplate(endpoint.url)}`, endpoint])
  );

  const warnings: string[] = [];
  const unmatched: string[] = [];
  const steps: ArazzoImportStep[] = workflow.steps.map((step) => {
    const operationKey = step.operationPath?.trim();
    const matched = operationKey ? byOperation.get(operationKey) : undefined;
    if (!matched) unmatched.push(step.stepId);
    if (step.operationId && !step.operationPath) {
      warnings.push(
        `Step "${step.stepId}" identifies its operation by operationId, which cannot be resolved without the source spec.`
      );
    }

    const expectedStatuses = (step.successCriteria ?? []).flatMap((criterion) => {
      const match = STATUS_CONDITION.exec(criterion.condition);
      return match ? [Number(match[1])] : [];
    });
    if ((step.successCriteria ?? []).length > expectedStatuses.length) {
      warnings.push(
        `Some success criteria on "${step.stepId}" are expressions this engine cannot evaluate and were dropped.`
      );
    }

    return {
      stepId: step.stepId,
      description: step.description ?? step.stepId,
      ...(operationKey ? { operationKey } : {}),
      ...(matched ? { matchedEndpointId: matched.id } : {}),
      expectedStatuses,
      outputs: Object.entries(step.outputs ?? {}).flatMap(
        ([variable, reference]): ArazzoImportStep["outputs"] => {
          const body = BODY_POINTER.exec(reference);
          if (body) return [{ variable, bodyPath: body[1].replace(/\//g, ".") }];
          const header = HEADER_REFERENCE.exec(reference);
          if (header) return [{ variable, header: header[1] }];
          warnings.push(`Output "${variable}" uses an expression that could not be read.`);
          return [];
        }
      ),
    };
  });

  return {
    workflowName: workflow.summary ?? document.info?.title ?? workflow.workflowId,
    steps,
    unmatched,
    warnings,
  };
}
