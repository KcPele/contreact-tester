import type { Abi, Chain, PublicClient } from "viem";
import { toFunctionSignature, type AbiFunction } from "viem";
import type { RunnerDependencies, RunnerOptions } from "./case-runner";
import { defaultRunnerDependencies } from "./case-runner";
import { createContractPublicClient, rpcHost } from "./contract-client";
import {
  executeContractCall,
  requiredConfirmations,
  type ContractExecutionInput,
  type ContractWriteSender,
} from "./contract-execution";
import {
  evaluateContractAssertions,
  contractStateTargetKey,
  resolveReturnPath,
} from "./contract-assertions";
import {
  createInvariantHistory,
  evaluateInvariants,
  requiredProbes,
  type InvariantHistory,
} from "./contract-invariants";
import type {
  ContractCallOutcome,
  ContractInvariant,
  ContractInvariantProbeResult,
  ContractRunEvidence,
  ContractStateDeltaTarget,
  ContractStateObservation,
  ContractTestCase,
} from "./contract-types";
import { normalizeChainValue } from "./contract-values";
import { completeRun, emitRunProgress } from "./run-lifecycle";
import type { ApiTestRun, TestCaseRunResult } from "./types";

export type ContractRunTarget = {
  id: string;
  name: string;
  address: `0x${string}`;
  chainId: number;
  abi: Abi;
};

export type ContractRunInput = {
  contract: ContractRunTarget;
  chain: Chain;
  testCases: readonly ContractTestCase[];
  /** Per-run opt-in for real transactions. Write cases skip without it. */
  allowWrites: boolean;
  /** RPC override — a fork or virtual-network URL; default chain RPC otherwise. */
  rpcUrl?: string;
  connectedAccount?: `0x${string}`;
  sendTransaction?: ContractWriteSender;
  stopOnFailure: boolean;
  trigger: ApiTestRun["trigger"];
  name?: string;
  /** Evaluated after every executed step; a break fails that step. */
  invariants?: readonly ContractInvariant[];
};

export type ContractRunOptions = Pick<RunnerOptions, "signal" | "onProgress"> & {
  /** Injectable for tests — defaults to the real viem executor. */
  executeCall?: (
    input: ContractExecutionInput
  ) => ReturnType<typeof executeContractCall>;
  createClient?: typeof createContractPublicClient;
};

function findFunction(abi: Abi, signature: string): AbiFunction | undefined {
  return abi.find(
    (item): item is AbiFunction =>
      item.type === "function" && toFunctionSignature(item) === signature
  );
}

function skippedResult(
  testCase: ContractTestCase,
  contractId: string,
  reason: string,
  dependencies: RunnerDependencies
): TestCaseRunResult {
  const now = dependencies.now().toISOString();
  return {
    id: dependencies.createId(),
    testCaseId: testCase.id,
    endpointId: contractId,
    testCaseName: testCase.name,
    status: "skipped",
    startedAt: now,
    completedAt: now,
    durationMs: 0,
    assertionResults: [],
    error: reason,
  };
}

function buildEvidence(
  testCase: ContractTestCase,
  input: ContractRunInput,
  outcome: ContractCallOutcome,
  transactionHash: `0x${string}` | undefined
): ContractRunEvidence {
  const { contract, chain, rpcUrl } = input;
  return {
    contractId: contract.id,
    address: contract.address,
    chainId: contract.chainId,
    functionSignature: testCase.functionSignature,
    mode: testCase.mode,
    caller: testCase.caller,
    // Raw stored inputs — exactly what the case carries and a user can audit.
    args: Object.entries(testCase.inputs).map(([path, value]) => ({ path, value })),
    ...(testCase.value !== undefined
      ? { valueWei: String(normalizeChainValue(testCase.value)) }
      : {}),
    blockTag: testCase.blockTag,
    rpcHost: rpcHost(rpcUrl, chain),
    ...(outcome.returnValue !== undefined
      ? { returnValue: normalizeChainValue(outcome.returnValue) }
      : {}),
    ...(outcome.revert
      ? {
          revert: {
            ...(outcome.revert.reason ? { reason: outcome.revert.reason } : {}),
            ...(outcome.revert.errorName ? { errorName: outcome.revert.errorName } : {}),
            ...(outcome.revert.errorArgs !== undefined
              ? { errorArgs: normalizeChainValue(outcome.revert.errorArgs) }
              : {}),
          },
        }
      : {}),
    ...(transactionHash ? { transactionHash } : {}),
    ...(outcome.receipt
      ? {
          receipt: {
            status: outcome.receipt.status,
            gasUsed: outcome.receipt.gasUsed.toString(),
            confirmations: outcome.receipt.confirmations,
            logs: outcome.receipt.logs.map((log) => ({
              address: log.address,
              ...(log.name ? { name: log.name } : {}),
              ...(log.args ? { args: normalizeChainValue(log.args) } : {}),
            })),
          },
        }
      : {}),
    ...(outcome.gasUsed !== undefined ? { gasUsed: outcome.gasUsed.toString() } : {}),
  };
}

async function observeStateTarget(
  client: PublicClient,
  contract: ContractRunTarget,
  target: ContractStateDeltaTarget
): Promise<unknown> {
  if (target.kind === "native-balance") {
    return client.getBalance({ address: target.address });
  }
  const fn = findFunction(contract.abi, target.signature);
  if (!fn || fn.inputs.length > 0) return undefined;
  if (fn.stateMutability !== "view" && fn.stateMutability !== "pure") {
    return undefined;
  }
  try {
    return await client.readContract({
      address: contract.address,
      abi: contract.abi,
      functionName: fn.name,
      args: [],
    });
  } catch {
    return undefined;
  }
}

/**
 * Read every probe an invariant set needs.
 *
 * Each probe is executed as a synthetic `read` case through the same executor
 * as ordinary cases, so input coercion, path resolution, and error handling are
 * identical — a probe cannot behave differently from a test case reading the
 * same function.
 */
export async function readInvariantProbes(
  invariants: readonly ContractInvariant[],
  input: ContractRunInput,
  client: PublicClient,
  executeCall: (
    call: ContractExecutionInput
  ) => ReturnType<typeof executeContractCall>,
  now: () => Date
): Promise<ContractInvariantProbeResult[]> {
  const results: ContractInvariantProbeResult[] = [];
  for (const probe of requiredProbes(invariants)) {
    const fn = findFunction(input.contract.abi, probe.functionSignature);
    if (!fn) {
      results.push({
        key: probe.key,
        error: `${probe.functionSignature} is not in the contract's ABI`,
      });
      continue;
    }
    if (fn.stateMutability !== "view" && fn.stateMutability !== "pure") {
      results.push({
        key: probe.key,
        error: `${probe.functionSignature} is not a view function — invariant probes must not change state`,
      });
      continue;
    }
    const timestamp = now().toISOString();
    const synthetic: ContractTestCase = {
      id: `invariant-probe-${probe.key}`,
      contractId: input.contract.id,
      name: `Invariant probe ${probe.key}`,
      enabled: true,
      functionSignature: probe.functionSignature,
      inputs: probe.inputs,
      arrayCounts: probe.arrayCounts ?? {},
      mode: "read",
      caller: { kind: "anonymous" },
      blockTag: "latest",
      assertions: [],
      source: "generated",
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    const executed = await executeCall({
      client,
      contract: input.contract,
      testCase: synthetic,
      fn,
      confirmations: 0,
    });
    if (!executed.ok) {
      results.push({ key: probe.key, error: executed.error });
      continue;
    }
    if (executed.outcome.revert) {
      results.push({
        key: probe.key,
        error: executed.outcome.revert.reason
          ?? executed.outcome.revert.errorName
          ?? "the probe call reverted",
      });
      continue;
    }
    const resolved = resolveReturnPath(executed.outcome.returnValue, probe.path);
    results.push(
      resolved.ok
        ? { key: probe.key, value: resolved.value }
        : { key: probe.key, error: resolved.message }
    );
  }
  return results;
}

/**
 * Capture the before-value of every distinct state-delta target in a case's
 * enabled assertions. Targets that cannot be observed (missing function,
 * non-view, pinned block) are left out, so their assertions fail honestly
 * with "no state observation" rather than comparing two undefined values.
 */
export async function observeStateTargets(
  client: PublicClient,
  contract: ContractRunTarget,
  testCase: ContractTestCase
): Promise<Map<string, unknown> | undefined> {
  const targets = new Map<string, ContractStateDeltaTarget>();
  for (const assertion of testCase.assertions) {
    if (
      assertion.enabled &&
      (assertion.kind === "state-delta-direction" || assertion.kind === "state-delta-equals")
    ) {
      const key = contractStateTargetKey(assertion.config.target);
      targets.set(key, assertion.config.target);
    }
  }
  if (targets.size === 0) return undefined;
  // A pinned historical block can never show a delta.
  if (testCase.blockTag !== "latest") return undefined;

  const before = new Map<string, unknown>();
  for (const [key, target] of targets) {
    const value = await observeStateTarget(client, contract, target);
    if (value !== undefined) before.set(key, value);
  }
  return before;
}

/**
 * Run contract test cases in order against a chain and produce one
 * `ApiTestRun` — the same report surface as HTTP runs.
 */
export async function runContractTestCases(
  input: ContractRunInput,
  dependencies: RunnerDependencies = defaultRunnerDependencies,
  options: ContractRunOptions = {}
): Promise<ApiTestRun> {
  const executeCall = options.executeCall ?? executeContractCall;
  const createClient = options.createClient ?? createContractPublicClient;
  const client = createClient(input.chain, {
    ...(input.rpcUrl ? { rpcUrl: input.rpcUrl } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });

  const id = dependencies.createId();
  emitRunProgress(options.onProgress, id, "queued", dependencies);
  const started = dependencies.now();
  emitRunProgress(options.onProgress, id, "running", dependencies);

  const results: TestCaseRunResult[] = [];
  const invariants = input.invariants ?? [];
  const invariantHistory: InvariantHistory = createInvariantHistory();
  let stopped = false;
  let canceled = options.signal?.aborted ?? false;

  // Baseline pass before the first step, so "unchanged" and "monotonic" compare
  // against the pre-sequence state rather than the state after step one.
  if (invariants.length > 0) {
    const baseline = await readInvariantProbes(
      invariants, input, client, executeCall, dependencies.now
    );
    evaluateInvariants(invariants, baseline, invariantHistory);
  }

  for (const testCase of input.testCases) {
    if (options.signal?.aborted) canceled = true;
    if (stopped || canceled) {
      results.push(
        skippedResult(
          testCase,
          input.contract.id,
          canceled ? "Skipped because the run was canceled" : "Skipped after an earlier failure",
          dependencies
        )
      );
      continue;
    }
    if (!testCase.enabled) {
      results.push(skippedResult(testCase, input.contract.id, "Test case is disabled", dependencies));
      continue;
    }
    if (testCase.mode === "write" && !input.allowWrites) {
      results.push(
        skippedResult(
          testCase,
          input.contract.id,
          "Write mode sends a real transaction — enable the per-run write opt-in to include this case",
          dependencies
        )
      );
      continue;
    }
    const fn = findFunction(input.contract.abi, testCase.functionSignature);
    if (!fn) {
      const now = dependencies.now().toISOString();
      results.push({
        id: dependencies.createId(),
        testCaseId: testCase.id,
        endpointId: input.contract.id,
        testCaseName: testCase.name,
        status: "error",
        startedAt: now,
        completedAt: now,
        durationMs: 0,
        assertionResults: [],
        error: `${testCase.functionSignature} no longer exists in the contract's ABI`,
        errorCode: "configuration",
      });
      stopped = input.stopOnFailure;
      continue;
    }

    const caseStarted = dependencies.now();
    const beforeState = await observeStateTargets(client, input.contract, testCase);
    const executed = await executeCall({
      client,
      contract: input.contract,
      testCase,
      fn,
      ...(input.connectedAccount ? { connectedAccount: input.connectedAccount } : {}),
      ...(testCase.mode === "write" && input.allowWrites && input.sendTransaction
        ? { sendTransaction: input.sendTransaction }
        : {}),
      confirmations: requiredConfirmations(testCase),
    });
    const caseCompleted = dependencies.now();

    if (!executed.ok) {
      results.push({
        id: dependencies.createId(),
        testCaseId: testCase.id,
        endpointId: input.contract.id,
        testCaseName: testCase.name,
        status: "error",
        startedAt: caseStarted.toISOString(),
        completedAt: caseCompleted.toISOString(),
        durationMs: caseCompleted.getTime() - caseStarted.getTime(),
        assertionResults: [],
        error: executed.error,
        errorCode: executed.code,
      });
      canceled = executed.code === "canceled";
      stopped = input.stopOnFailure && executed.code !== "canceled";
      continue;
    }

    const { outcome } = executed;
    let observations: Record<string, ContractStateObservation> | undefined;
    if (beforeState && beforeState.size > 0) {
      observations = {};
      for (const [key, before] of beforeState) {
        const target = stateTargetFromKey(key, testCase);
        if (!target) continue;
        const after = await observeStateTarget(client, input.contract, target);
        if (after !== undefined) observations[key] = { before, after };
      }
    }

    const assertionResults = evaluateContractAssertions(testCase.assertions, outcome, {
      abi: input.contract.abi,
      ...(observations ? { observations } : {}),
    });
    // Invariants are checked after every executed step, so a break is
    // attributed to the step that caused it rather than to the run as a whole.
    if (invariants.length > 0) {
      const probes = await readInvariantProbes(
        invariants, input, client, executeCall, dependencies.now
      );
      assertionResults.push(...evaluateInvariants(invariants, probes, invariantHistory));
    }
    const failed = assertionResults.some((result) => !result.passed);
    results.push({
      id: dependencies.createId(),
      testCaseId: testCase.id,
      endpointId: input.contract.id,
      testCaseName: testCase.name,
      status: failed ? "failed" : "passed",
      startedAt: caseStarted.toISOString(),
      completedAt: caseCompleted.toISOString(),
      durationMs: caseCompleted.getTime() - caseStarted.getTime(),
      contract: buildEvidence(testCase, input, outcome, executed.transactionHash),
      assertionResults,
    });
    stopped = input.stopOnFailure && failed;
  }

  const completed = dependencies.now();
  if (options.signal?.aborted) canceled = true;
  return completeRun(
    {
      id,
      backendId: input.contract.id,
      name: input.name ?? `${input.contract.name} contract tests`,
      trigger: input.trigger,
      startedAt: started,
      completedAt: completed,
      canceled,
      results,
    },
    dependencies,
    options
  );
}

function stateTargetFromKey(
  key: string,
  testCase: ContractTestCase
): ContractStateDeltaTarget | undefined {
  for (const assertion of testCase.assertions) {
    if (
      (assertion.kind === "state-delta-direction" || assertion.kind === "state-delta-equals") &&
      contractStateTargetKey(assertion.config.target) === key
    ) {
      return assertion.config.target;
    }
  }
  return undefined;
}
