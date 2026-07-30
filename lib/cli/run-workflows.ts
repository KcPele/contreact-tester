import { CHAINS, type SupportedChainId } from "@/lib/chains";
import {
  createContractWorkflowExecutor,
  type WorkflowContractTarget,
} from "@/lib/testing/contract-workflow-executor";
import type { TestingProjectContent } from "@/lib/testing/project-manifest";
import type { ApiTestRun } from "@/lib/testing/types";
import { buildWorkflowPlan } from "@/lib/testing/workflow-plan";
import { runTestWorkflow } from "@/lib/testing/workflow";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { createNodeRequestExecutor } from "./node-request-executor";
import { portableEndpointToConfig } from "./portable-endpoint";
import { environmentVariableName, RPC_ENV_PREFIX, type CliEnvironment } from "./runtime-config";

/**
 * Headless execution of workflows, including hybrid ones.
 *
 * A workflow that mixes HTTP and contract steps runs through the same engine
 * and the same contract executor factory the browser uses. Writes cannot run:
 * no wallet exists here, so a write step reports why it was skipped.
 */

export type WorkflowRunPlan = {
  workflowId: string;
  name: string;
};

export function selectWorkflows(
  content: TestingProjectContent,
  options: { workflowId?: string } = {}
): WorkflowRunPlan[] {
  return content.workflows
    .filter((workflow) => workflow.enabled)
    .filter((workflow) => !options.workflowId || workflow.id === options.workflowId)
    .map((workflow) => ({ workflowId: workflow.id, name: workflow.name }));
}

function contractTargets(
  content: TestingProjectContent,
  environment: CliEnvironment
): WorkflowContractTarget[] {
  return (content.contracts ?? [])
    .filter((contract) => contract.chainId in CHAINS)
    .map((contract) => {
      const rpcUrl = environment[environmentVariableName(RPC_ENV_PREFIX, contract.rpcReference)];
      return {
        id: contract.id,
        name: contract.name,
        address: contract.address as `0x${string}`,
        chainId: contract.chainId,
        abi: contract.abi as never,
        chain: CHAINS[contract.chainId as SupportedChainId].chain,
        ...(rpcUrl ? { rpcUrl } : {}),
      };
    });
}

export async function runWorkflows(input: {
  content: TestingProjectContent;
  plans: readonly WorkflowRunPlan[];
  environment: CliEnvironment;
  baseUrl: string;
  secretValues?: string[];
  runtimeSecrets: Readonly<Record<string, string>>;
  timeoutMs: number;
  signal?: AbortSignal;
  fetchImplementation?: typeof fetch;
}): Promise<{ runs: ApiTestRun[]; errors: string[] }> {
  const endpoints = new Map<string, EndpointConfig>(
    input.content.endpoints.map((definition) => [
      definition.id,
      portableEndpointToConfig(definition),
    ])
  );
  const targets = contractTargets(input.content, input.environment);
  const executeContract = targets.length > 0
    ? createContractWorkflowExecutor({
        contracts: targets,
        // No wallet headlessly, so a write step is skipped with a reason.
        allowWrites: false,
      })
    : undefined;

  const runs: ApiTestRun[] = [];
  const errors: string[] = [];

  for (const plan of input.plans) {
    const workflow = input.content.workflows.find((entry) => entry.id === plan.workflowId);
    if (!workflow) continue;

    const built = buildWorkflowPlan({
      backendId: input.content.backend.id,
      workflow,
      testCases: input.content.testCases,
      endpoints: [...endpoints.values()],
      environments: input.content.environments as never,
      dataTables: input.content.dataTables,
      runtimeSecrets: input.runtimeSecrets,
      ...(input.content.contractTestCases
        ? { contractTestCases: input.content.contractTestCases }
        : {}),
    });
    if (!built.ok) {
      errors.push(`${workflow.name}: ${built.errors.join("; ")}`);
      continue;
    }

    const descriptors = new Map(built.executions.map((item) => [item.id, item]));
    const execute = createNodeRequestExecutor({
      baseUrl: input.baseUrl,
      fetchImplementation: input.fetchImplementation,
      source: (testCase, context) => {
        const descriptor = context.executionId
          ? descriptors.get(context.executionId)
          : undefined;
        if (!descriptor) {
          throw new Error(`Workflow step ${testCase.id} has no materialised execution`);
        }
        return {
          testCase,
          endpoint: descriptor.endpoint,
          ...(input.secretValues ? { secretValues: input.secretValues } : {}),
        };
      },
    });

    const outcome = await runTestWorkflow(built.input, execute, undefined, {
      timeoutMs: input.timeoutMs,
      ...(input.signal ? { signal: input.signal } : {}),
      ...(executeContract ? { executeContract } : {}),
    });
    runs.push(outcome.run);
  }

  return { runs, errors };
}
