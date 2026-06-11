import { decodeFunctionData, toFunctionSignature, type AbiFunction } from "viem";
import type { SavedContract } from "@/components/dashboard/types";

export type CalldataMatch = {
  contractName: string;
  chainId: number;
  functionName: string;
  signature: string;
  args: readonly unknown[];
};

export type CalldataDecodeResult =
  | { ok: true; matches: CalldataMatch[] }
  | { ok: false; selector: string; error: string };

/** Try to decode calldata against every registered contract ABI. */
export function decodeCalldata(
  data: string,
  contracts: SavedContract[]
): CalldataDecodeResult {
  const hex = data.trim();
  if (!/^0x[0-9a-fA-F]{8,}$/.test(hex)) {
    return {
      ok: false,
      selector: hex.slice(0, 10),
      error: "Enter 0x-prefixed calldata (at least a 4-byte selector).",
    };
  }

  const matches: CalldataMatch[] = [];
  for (const contract of contracts) {
    try {
      const decoded = decodeFunctionData({
        abi: contract.abi,
        data: hex as `0x${string}`,
      });
      const fn = contract.abi.find(
        (item): item is AbiFunction =>
          item.type === "function" && item.name === decoded.functionName
      );
      matches.push({
        contractName: contract.name,
        chainId: contract.chainId,
        functionName: decoded.functionName,
        signature: fn ? toFunctionSignature(fn) : decoded.functionName,
        args: decoded.args ?? [],
      });
    } catch {
      // not this contract's ABI
    }
  }

  if (matches.length === 0) {
    return {
      ok: false,
      selector: hex.slice(0, 10),
      error: "No registered ABI matches this selector.",
    };
  }
  return { ok: true, matches };
}
