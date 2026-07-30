import { CHAINS, type SupportedChainId } from "@/lib/chains";
import { runContractTestCases } from "@/lib/testing/contract-runner";
import type { ContractTestCase } from "@/lib/testing/contract-types";
import type {
  PortableContractDefinition,
  TestingProjectContent,
} from "@/lib/testing/project-manifest";
import type { ApiTestRun } from "@/lib/testing/types";
import { environmentVariableName, RPC_ENV_PREFIX, type CliEnvironment } from "./runtime-config";

/**
 * Headless contract execution.
 *
 * Writes are structurally impossible here: signing needs a wallet, and the CLI
 * has none. `allowWrites` is therefore never set, so write cases skip with the
 * runner's own stated reason rather than failing or, worse, appearing to pass.
 * Reads, simulations and invariants all run exactly as they do in the browser.
 */

export type ContractRunPlan = {
  contract: PortableContractDefinition;
  cases: ContractTestCase[];
  rpcVariable: string;
  rpcUrl?: string;
};

export type ContractPlanResult = {
  plans: ContractRunPlan[];
  /** Contracts that cannot run, with the reason — never silently dropped. */
  errors: string[];
};

function isSupportedChain(chainId: number): chainId is SupportedChainId {
  return chainId in CHAINS;
}

export function planContractRuns(
  content: TestingProjectContent,
  environment: CliEnvironment,
  options: { suiteId?: string } = {}
): ContractPlanResult {
  const contracts = content.contracts ?? [];
  const allCases = content.contractTestCases ?? [];
  const suites = content.contractSuites ?? [];
  const plans: ContractRunPlan[] = [];
  const errors: string[] = [];

  const suite = options.suiteId
    ? suites.find((entry) => entry.id === options.suiteId)
    : undefined;
  if (options.suiteId && !suite) return { plans: [], errors: [] };

  for (const contract of contracts) {
    if (suite && suite.contractId !== contract.id) continue;
    if (!isSupportedChain(contract.chainId)) {
      errors.push(
        `Contract "${contract.name}" targets chain ${contract.chainId}, which this runner does not know`
      );
      continue;
    }

    const selected = suite
      ? suite.testCaseIds
          .map((id) => allCases.find((entry) => entry.id === id))
          .filter((entry): entry is ContractTestCase => Boolean(entry?.enabled))
      : allCases.filter((entry) => entry.contractId === contract.id && entry.enabled);
    if (selected.length === 0) continue;

    const rpcVariable = environmentVariableName(RPC_ENV_PREFIX, contract.rpcReference);
    const rpcUrl = environment[rpcVariable];
    plans.push({
      contract,
      cases: selected,
      rpcVariable,
      ...(rpcUrl ? { rpcUrl } : {}),
    });
  }

  return { plans, errors };
}

export async function runContractPlans(
  plans: readonly ContractRunPlan[],
  content: TestingProjectContent,
  options: { stopOnFailure: boolean; signal?: AbortSignal }
): Promise<ApiTestRun[]> {
  const suites = content.contractSuites ?? [];
  const runs: ApiTestRun[] = [];

  for (const plan of plans) {
    const invariants = suites
      .filter((suite) => suite.contractId === plan.contract.id)
      .flatMap((suite) => suite.invariants ?? []);

    runs.push(
      await runContractTestCases(
        {
          contract: {
            id: plan.contract.id,
            name: plan.contract.name,
            address: plan.contract.address as `0x${string}`,
            chainId: plan.contract.chainId,
            abi: plan.contract.abi as never,
          },
          chain: CHAINS[plan.contract.chainId as SupportedChainId].chain,
          testCases: plan.cases,
          // No wallet headlessly, so real transactions are never possible.
          allowWrites: false,
          ...(plan.rpcUrl ? { rpcUrl: plan.rpcUrl } : {}),
          ...(invariants.length > 0 ? { invariants } : {}),
          stopOnFailure: options.stopOnFailure,
          trigger: "ci",
          name: `${plan.contract.name} contract tests`,
        },
        undefined,
        options.signal ? { signal: options.signal } : {}
      )
    );
  }

  return runs;
}
