import { toFunctionSignature, type Abi, type AbiFunction, type Chain } from "viem";
import { createContractPublicClient } from "./contract-client";
import { executeContractCall, requiredConfirmations } from "./contract-execution";
import type { ContractWriteSender } from "./contract-execution";
import { evaluateContractAssertions } from "./contract-assertions";
import type { ContractTestCase } from "./contract-types";
import { defaultRunnerDependencies, type RunnerDependencies } from "./case-runner";
import type { WorkflowContractExecutor } from "./workflow";

/**
 * Bridges the chain into the workflow engine.
 *
 * `workflow.ts` stays chain-agnostic and takes an executor; this builds one from
 * a set of registered contracts. The same factory serves the browser (wallet
 * sender supplied) and the CLI (no sender, so writes cannot run), which is what
 * keeps a hybrid workflow behaving identically in both.
 */

export type WorkflowContractTarget = {
  id: string;
  name: string;
  address: `0x${string}`;
  chainId: number;
  abi: Abi;
  chain: Chain;
  rpcUrl?: string;
};

export type ContractWorkflowExecutorInput = {
  contracts: readonly WorkflowContractTarget[];
  /** Omitted headlessly; without it a write step reports why it cannot run. */
  sendTransaction?: ContractWriteSender;
  connectedAccount?: `0x${string}`;
  allowWrites: boolean;
  dependencies?: RunnerDependencies;
};

export function createContractWorkflowExecutor(
  input: ContractWorkflowExecutorInput
): WorkflowContractExecutor {
  const dependencies = input.dependencies ?? defaultRunnerDependencies;
  const byId = new Map(input.contracts.map((contract) => [contract.id, contract]));

  return async (step, context) => {
    const started = dependencies.now();
    const fail = (message: string, code: "configuration" | "transport" = "configuration") => ({
      result: {
        id: dependencies.createId(),
        testCaseId: step.testCase.id,
        endpointId: step.contractId,
        testCaseName: step.testCase.name,
        status: "error" as const,
        startedAt: started.toISOString(),
        completedAt: dependencies.now().toISOString(),
        durationMs: 0,
        assertionResults: [],
        error: message,
        errorCode: code,
      },
    });

    const contract = byId.get(step.contractId);
    if (!contract) return fail(`Contract "${step.contractId}" is not registered for this workflow`);

    const fn = contract.abi.find(
      (item): item is AbiFunction =>
        item.type === "function" && toFunctionSignature(item) === step.testCase.functionSignature
    );
    if (!fn) {
      return fail(`${step.testCase.functionSignature} is not in ${contract.name}'s ABI`);
    }

    if (step.testCase.mode === "write" && (!input.allowWrites || !input.sendTransaction)) {
      return {
        result: {
          id: dependencies.createId(),
          testCaseId: step.testCase.id,
          endpointId: step.contractId,
          testCaseName: step.testCase.name,
          status: "skipped" as const,
          startedAt: started.toISOString(),
          completedAt: dependencies.now().toISOString(),
          durationMs: 0,
          assertionResults: [],
          error: input.sendTransaction
            ? "Write step skipped — enable the per-run write opt-in to include it"
            : "Write step skipped — no wallet is available to sign it",
        },
      };
    }

    const client = createContractPublicClient(contract.chain, {
      ...(contract.rpcUrl ? { rpcUrl: contract.rpcUrl } : {}),
      ...(context.signal ? { signal: context.signal } : {}),
    });

    const executed = await executeContractCall({
      client,
      contract: { address: contract.address, abi: contract.abi },
      testCase: step.testCase as ContractTestCase,
      fn,
      ...(input.connectedAccount ? { connectedAccount: input.connectedAccount } : {}),
      ...(step.testCase.mode === "write" && input.sendTransaction
        ? { sendTransaction: input.sendTransaction }
        : {}),
      confirmations: requiredConfirmations(step.testCase),
    });

    const completed = dependencies.now();
    if (!executed.ok) return fail(executed.error, "transport");

    const assertionResults = evaluateContractAssertions(
      step.testCase.assertions,
      executed.outcome,
      { abi: contract.abi }
    );
    const failed = assertionResults.some((entry) => !entry.passed);

    return {
      outcome: executed.outcome,
      result: {
        id: dependencies.createId(),
        testCaseId: step.testCase.id,
        endpointId: step.contractId,
        testCaseName: step.testCase.name,
        status: failed ? "failed" : "passed",
        startedAt: started.toISOString(),
        completedAt: completed.toISOString(),
        durationMs: completed.getTime() - started.getTime(),
        assertionResults,
      },
    };
  };
}
