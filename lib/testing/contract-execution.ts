import {
  BaseError,
  ContractFunctionRevertedError,
  decodeEventLog,
  type Abi,
  type AbiFunction,
  type Log,
  type PublicClient,
} from "viem";
import { buildFields, validateLeaf } from "@/modules/contract/utils/abi-form";
import { coerceArgs, coerceNativeAmount } from "@/modules/contract/utils/coerce";
import type {
  ContractCallOutcome,
  ContractEventRecord,
  ContractRevertInfo,
  ContractTestCase,
} from "./contract-types";

/** Sends an already-simulated transaction and resolves its hash. */
export type ContractWriteSender = (request: unknown) => Promise<`0x${string}`>;

export type ContractExecutionInput = {
  client: PublicClient;
  contract: { address: `0x${string}`; abi: Abi };
  testCase: ContractTestCase;
  fn: AbiFunction;
  /** The connected wallet, when the run has one. */
  connectedAccount?: `0x${string}`;
  /** Required for write mode; absent senders make writes a configuration error. */
  sendTransaction?: ContractWriteSender;
  /** Confirmations to wait for on writes — the max any receipt assertion needs. */
  confirmations: number;
};

export type ContractExecutionResult =
  | { ok: true; outcome: ContractCallOutcome; transactionHash?: `0x${string}` }
  | { ok: false; code: "transport" | "canceled" | "configuration"; error: string };

function configurationError(error: string): ContractExecutionResult {
  return { ok: false, code: "configuration", error };
}

/** Decode a thrown error into revert evidence, or null when it is not a revert. */
export function decodeRevert(error: unknown): ContractRevertInfo | null {
  if (!(error instanceof BaseError)) return null;
  const revert = error.walk(
    (cause) => cause instanceof ContractFunctionRevertedError
  );
  if (!(revert instanceof ContractFunctionRevertedError)) return null;
  const data = revert.data;
  const rawName =
    data && typeof data === "object" && "errorName" in data
      ? String((data as { errorName: unknown }).errorName)
      : undefined;
  // "Error" and "Panic" are the built-in revert channels, not custom
  // errors — their reason already carries the detail, so only genuine
  // custom errors surface a name for `revert-error-name` assertions.
  const isCustomError = rawName !== undefined && rawName !== "Error" && rawName !== "Panic";
  const decoded = isCustomError
    ? {
        errorName: rawName,
        errorArgs: (data as { args?: Record<string, unknown> }).args,
      }
    : {};
  const errorName = "errorName" in decoded ? decoded.errorName : undefined;
  return {
    // Error(string)/Panic carry a reason; decoded custom errors are named
    // in the message; anything else keeps viem's short message.
    reason:
      revert.reason ??
      (errorName
        ? `${revert.shortMessage} (${errorName})`
        : revert.shortMessage),
    ...decoded,
  };
}

function isContractRevert(error: unknown): boolean {
  return decodeRevert(error) !== null;
}

function errorMessage(error: unknown): string {
  if (error instanceof BaseError) return error.shortMessage || error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}

/** True when the wallet actively rejected the request — the run should stop. */
function isUserRejection(error: unknown): boolean {
  if (!(error instanceof BaseError)) return false;
  return error.walk(
    (cause) =>
      typeof (cause as { code?: unknown }).code === "number" &&
      (cause as { code: number }).code === 4001
  ) !== null;
}

function resolveAccount(
  input: ContractExecutionInput
): { ok: true; account?: `0x${string}` } | { ok: false; error: string } {
  const { caller, mode } = input.testCase;
  if (caller.kind === "anonymous") {
    if (mode === "write") {
      return { ok: false, error: "A write case needs a caller — anonymous accounts cannot send transactions" };
    }
    return { ok: true };
  }
  if (caller.kind === "impersonated") {
    if (mode === "write") {
      return {
        ok: false,
        error: "Impersonated callers can read and simulate but cannot send real transactions — switch the caller to the connected wallet",
      };
    }
    return { ok: true, account: caller.address };
  }
  if (!input.connectedAccount) {
    return { ok: false, error: "The case calls as the connected wallet, but no wallet is connected" };
  }
  return { ok: true, account: input.connectedAccount };
}

type PreparedCall =
  | { ok: true; args: unknown[]; value: bigint; account?: `0x${string}`; blockNumber?: bigint; gas?: bigint }
  | { ok: false; error: string };

/** Validate and coerce the stored inputs into the exact call parameters. */
export function prepareContractCall(input: ContractExecutionInput): PreparedCall {
  const { testCase, fn } = input;

  const descriptors = buildFields(fn);
  const getValue = (path: string) => testCase.inputs[path] ?? "";
  const getCount = (path: string) => testCase.arrayCounts[path] ?? 1;

  for (const descriptor of descriptors) {
    const invalid = validateLeaf(descriptor, getValue(descriptor.path));
    if (invalid) {
      return { ok: false, error: `Input "${descriptor.label}" (${descriptor.path}) is invalid: ${invalid}` };
    }
  }

  const payable = fn.stateMutability === "payable";
  if (testCase.value !== undefined && !payable && testCase.mode !== "read") {
    return { ok: false, error: `${testCase.functionSignature} is not payable, but the case carries a native value` };
  }
  if (testCase.value !== undefined && testCase.mode === "read") {
    return { ok: false, error: "Reads cannot carry a native value — use simulate for payable calls" };
  }

  let args: unknown[];
  let value = 0n;
  try {
    args = coerceArgs(descriptors, getValue, getCount);
    value = testCase.value === undefined ? 0n : coerceNativeAmount(testCase.value);
  } catch (error) {
    return { ok: false, error: `Inputs could not be coerced: ${errorMessage(error)}` };
  }

  let gas: bigint | undefined;
  if (testCase.gasLimit !== undefined) {
    try {
      gas = BigInt(testCase.gasLimit);
    } catch {
      return { ok: false, error: `Gas limit "${testCase.gasLimit}" is not an integer` };
    }
  }

  let blockNumber: bigint | undefined;
  if (testCase.blockTag !== "latest") {
    if (testCase.mode === "write") {
      return { ok: false, error: "A write case cannot pin a historical block — writes always target the chain head" };
    }
    try {
      blockNumber = BigInt(testCase.blockTag.blockNumber);
    } catch {
      return { ok: false, error: `Block number "${testCase.blockTag.blockNumber}" is not an integer` };
    }
  }

  // Caller resolution last — it depends on run context (wallet), and the
  // intrinsic case errors above are the more useful failures to surface.
  const account = resolveAccount(input);
  if (!account.ok) return { ok: false, error: account.error };

  return { ok: true, args, value, account: account.account, blockNumber, gas };
}

/** Decode receipt logs with the tested contract's ABI, tried on every log. */
export function decodeContractLogs(
  logs: readonly Log[],
  abi: Abi
): ContractEventRecord[] {
  return logs.map((log) => {
    try {
      const decoded = decodeEventLog({
        abi,
        topics: log.topics,
        data: log.data,
      });
      return {
        address: log.address,
        name: decoded.eventName,
        args: (decoded.args ?? {}) as Record<string, unknown>,
      };
    } catch {
      return { address: log.address };
    }
  });
}

/** Confirmations a write must reach — the most any enabled receipt assertion asks. */
export function requiredConfirmations(testCase: ContractTestCase): number {
  return testCase.assertions.reduce(
    (max, assertion) =>
      assertion.enabled && assertion.kind === "receipt-confirmations-min"
        ? Math.max(max, assertion.config.min)
        : max,
    1
  );
}

/** Execute one prepared contract case in its configured mode. */
export async function executeContractCall(
  input: ContractExecutionInput
): Promise<ContractExecutionResult> {
  const { client, contract, testCase, fn } = input;
  const prepared = prepareContractCall(input);
  if (!prepared.ok) return configurationError(prepared.error);
  const { args, value, account, blockNumber, gas } = prepared;
  const call = {
    address: contract.address,
    abi: contract.abi,
    functionName: fn.name,
    args,
    ...(account ? { account } : {}),
    ...(gas !== undefined ? { gas } : {}),
  } as const;

  if (testCase.mode === "read") {
    try {
      const returnValue = await client.readContract({
        ...call,
        ...(blockNumber !== undefined ? { blockNumber } : {}),
      });
      return { ok: true, outcome: { mode: "read", returnValue } };
    } catch (error) {
      if (isContractRevert(error)) {
        return { ok: true, outcome: { mode: "read", revert: decodeRevert(error)! } };
      }
      return { ok: false, code: "transport", error: errorMessage(error) };
    }
  }

  try {
    const simulated = await client.simulateContract({
      ...call,
      ...(value > 0n ? { value } : {}),
      ...(blockNumber !== undefined && testCase.mode === "simulate" ? { blockNumber } : {}),
    });

    if (testCase.mode === "simulate") {
      let gasUsed: bigint | undefined;
      try {
        gasUsed = await client.estimateContractGas({
          ...call,
          ...(value > 0n ? { value } : {}),
        });
      } catch {
        // Estimation can fail where simulation succeeds (node differences);
        // gas assertions then report the missing measurement honestly.
      }
      return {
        ok: true,
        outcome: { mode: "simulate", returnValue: simulated.result, gasUsed },
      };
    }

    // Write mode — the simulation already proved the call; never send without
    // an explicit sender, which the run only provides after per-run opt-in.
    if (!input.sendTransaction) {
      return configurationError(
        "Write mode requires the per-run write opt-in — no transaction sender was provided"
      );
    }
    let hash: `0x${string}`;
    try {
      hash = await input.sendTransaction(simulated.request);
    } catch (error) {
      if (isUserRejection(error)) {
        return { ok: false, code: "canceled", error: "Transaction was rejected in the wallet" };
      }
      if (isContractRevert(error)) {
        return { ok: true, outcome: { mode: "write", revert: decodeRevert(error)! } };
      }
      return { ok: false, code: "transport", error: errorMessage(error) };
    }

    const receipt = await client.waitForTransactionReceipt({
      hash,
      confirmations: Math.max(1, input.confirmations),
    });
    const logs = decodeContractLogs(receipt.logs, contract.abi);
    const confirmations = Math.max(1, input.confirmations);
    const outcome: ContractCallOutcome = {
      mode: "write",
      receipt: {
        status: receipt.status,
        gasUsed: receipt.gasUsed,
        confirmations,
        logs,
      },
      gasUsed: receipt.gasUsed,
      ...(receipt.status === "reverted"
        ? { revert: { reason: "The transaction reverted on-chain" } }
        : {}),
    };
    return { ok: true, outcome, transactionHash: hash };
  } catch (error) {
    if (isContractRevert(error)) {
      return {
        ok: true,
        outcome: { mode: testCase.mode, revert: decodeRevert(error)! },
      };
    }
    return { ok: false, code: "transport", error: errorMessage(error) };
  }
}
