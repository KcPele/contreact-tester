import type { Abi, AbiFunction, AbiParameter } from "abitype";

/**
 * ABI evidence for contract drafting.
 *
 * An ABI is already public and value-free — it declares types, not data — so it
 * needs no redaction. What it does need is *narrowing*: only functions a draft
 * may legitimately target are described, so the model is never in a position to
 * propose a transfer and have it rejected downstream.
 *
 * The deployed address and RPC endpoint are excluded. Neither helps the model
 * write a better assertion, and the RPC URL routinely carries an API key.
 */

export type ContractOperationParameter = {
  /** Leaf path the ABI form uses, e.g. `owner` or `order.amount`. */
  path: string;
  type: string;
  components?: ContractOperationParameter[];
};

export type ContractOperationFunction = {
  signature: string;
  name: string;
  stateMutability: "pure" | "view" | "nonpayable" | "payable";
  inputs: ContractOperationParameter[];
  outputs: Array<{ path: string; type: string }>;
};

export type ContractOperationInput = {
  contractId: string;
  contractName: string;
  chainId: number;
  functions: ContractOperationFunction[];
  /** Custom errors the contract declares, so revert assertions can be exact. */
  errors: Array<{ name: string; inputs: string[] }>;
  /** Functions excluded from drafting, with the reason. */
  excluded: Array<{ name: string; reason: string }>;
};

const MAX_FUNCTIONS = 40;
const MAX_DEPTH = 4;

function parameterType(parameter: AbiParameter): string {
  return parameter.type;
}

function expandParameters(
  parameters: readonly AbiParameter[],
  prefix: string,
  depth: number
): ContractOperationParameter[] {
  if (depth > MAX_DEPTH) return [];
  return parameters.map((parameter, index) => {
    const name = parameter.name && parameter.name.length > 0 ? parameter.name : String(index);
    const path = prefix.length === 0 ? name : `${prefix}.${name}`;
    const components = "components" in parameter && Array.isArray(parameter.components)
      ? expandParameters(parameter.components, path, depth + 1)
      : undefined;
    return {
      path,
      type: parameterType(parameter),
      ...(components && components.length > 0 ? { components } : {}),
    };
  });
}

function signatureOf(entry: AbiFunction): string {
  const types = entry.inputs.map((input) => canonicalType(input)).join(",");
  return `${entry.name}(${types})`;
}

function canonicalType(parameter: AbiParameter): string {
  if ("components" in parameter && Array.isArray(parameter.components)) {
    const inner = parameter.components.map(canonicalType).join(",");
    // `tuple[]` and `tuple` both expand to their component list.
    return parameter.type.replace("tuple", `(${inner})`);
  }
  return parameter.type;
}

function leafPaths(parameters: readonly ContractOperationParameter[]): string[] {
  return parameters.flatMap((parameter) =>
    parameter.components && parameter.components.length > 0
      ? leafPaths(parameter.components)
      : [parameter.path]
  );
}

/**
 * Only `view` and `pure` functions are offered.
 *
 * A draft is reviewed before it runs, but drafting a state-changing call still
 * invites someone to approve it without thinking about gas or irreversibility.
 * Those cases are authored deliberately, from the contract page.
 */
export function contractOperationFromAbi(input: {
  contractId: string;
  contractName: string;
  chainId: number;
  abi: Abi;
}): ContractOperationInput {
  const functions: ContractOperationFunction[] = [];
  const excluded: ContractOperationInput["excluded"] = [];

  for (const entry of input.abi) {
    if (entry.type !== "function") continue;
    if (functions.length >= MAX_FUNCTIONS) {
      excluded.push({ name: entry.name, reason: "Beyond the function limit for one prompt." });
      continue;
    }
    if (entry.stateMutability !== "view" && entry.stateMutability !== "pure") {
      excluded.push({
        name: entry.name,
        reason: `${entry.stateMutability} functions are authored by hand, not drafted.`,
      });
      continue;
    }
    functions.push({
      signature: signatureOf(entry),
      name: entry.name,
      stateMutability: entry.stateMutability,
      inputs: expandParameters(entry.inputs, "", 0),
      outputs: expandParameters(entry.outputs, "", 0).map(({ path, type }) => ({ path, type })),
    });
  }

  const errors = input.abi.flatMap((entry) =>
    entry.type === "error"
      ? [{ name: entry.name, inputs: entry.inputs.map(canonicalType) }]
      : []
  );

  return {
    contractId: input.contractId,
    contractName: input.contractName,
    chainId: input.chainId,
    functions,
    errors,
    excluded,
  };
}

/** The scope the model's output is validated against. */
export function contractDraftScope(operation: ContractOperationInput): {
  allowedSignatures: string[];
  allowedInputPaths: Record<string, string[]>;
  allowedEvidenceReferences: string[];
} {
  const allowedInputPaths: Record<string, string[]> = {};
  for (const entry of operation.functions) {
    allowedInputPaths[entry.signature] = leafPaths(entry.inputs);
  }
  return {
    allowedSignatures: operation.functions.map((entry) => entry.signature),
    allowedInputPaths,
    allowedEvidenceReferences: [
      `contract:${operation.contractName}`,
      ...operation.functions.map((entry) => `function:${entry.signature}`),
      ...operation.errors.map((entry) => `error:${entry.name}`),
    ],
  };
}
