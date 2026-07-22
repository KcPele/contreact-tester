import { isAddress, type AbiFunction, type AbiParameter } from "viem";
import type { BaseKind, FieldDescriptor } from "../types";

export const MAX_NESTING_DEPTH = 3;

const ARRAY_RE = /^(.*)\[(\d*)\]$/;
const UINT_RE = /^uint(\d+)?$/;
const INT_RE = /^int(\d+)?$/;
const BYTES_N_RE = /^bytes(\d+)$/;

type ParsedType = {
  base: BaseKind;
  size?: number;
  elementType?: string;
  fixedLength?: number;
};

function parseAbiType(type: string): ParsedType {
  const arrayMatch = type.match(ARRAY_RE);
  if (arrayMatch) {
    return {
      base: "array",
      elementType: arrayMatch[1],
      fixedLength: arrayMatch[2] ? Number(arrayMatch[2]) : undefined,
    };
  }
  if (type === "tuple") return { base: "tuple" };
  if (type === "address") return { base: "address" };
  if (type === "bool") return { base: "bool" };
  if (type === "string") return { base: "string" };
  if (type === "bytes") return { base: "bytes" };
  const bytesN = type.match(BYTES_N_RE);
  if (bytesN) return { base: "bytes", size: Number(bytesN[1]) };
  const uint = type.match(UINT_RE);
  if (uint) return { base: "uint", size: uint[1] ? Number(uint[1]) : 256 };
  const int = type.match(INT_RE);
  if (int) return { base: "int", size: int[1] ? Number(int[1]) : 256 };
  // Unknown / exotic type — fall back to raw JSON entry.
  return { base: "json" };
}

export function buildField(
  param: AbiParameter,
  path: string,
  depth = 0
): FieldDescriptor {
  const parsed = parseAbiType(param.type);
  const label = param.name || `arg ${path.split(".").at(-1)}`;

  if (depth >= MAX_NESTING_DEPTH && (parsed.base === "tuple" || parsed.base === "array")) {
    return { path, label, abiType: param.type, base: "json" };
  }

  if (parsed.base === "tuple") {
    const components =
      "components" in param && param.components
        ? param.components.map((component, i) =>
            buildField(component, `${path}.${component.name || i}`, depth + 1)
          )
        : [];
    return { path, label, abiType: param.type, base: "tuple", components };
  }

  if (parsed.base === "array") {
    const elementParam: AbiParameter = {
      ...param,
      type: parsed.elementType!,
      name: "",
    };
    return {
      path,
      label,
      abiType: param.type,
      base: "array",
      elementParam,
      fixedLength: parsed.fixedLength,
    };
  }

  return {
    path,
    label,
    abiType: param.type,
    base: parsed.base,
    size: parsed.size,
  };
}

export function buildFields(fn: AbiFunction): FieldDescriptor[] {
  return fn.inputs.map((input, i) => buildField(input, String(i)));
}

/**
 * Flatten a descriptor tree into its leaf fields, expanding array rows
 * according to the current row count for each array node.
 */
export function collectLeaves(
  descriptors: FieldDescriptor[],
  getCount: (path: string) => number
): FieldDescriptor[] {
  const leaves: FieldDescriptor[] = [];
  for (const descriptor of descriptors) {
    if (descriptor.base === "tuple") {
      leaves.push(...collectLeaves(descriptor.components ?? [], getCount));
    } else if (descriptor.base === "array") {
      const count = descriptor.fixedLength ?? getCount(descriptor.path);
      for (let i = 0; i < count; i++) {
        const element = buildField(
          descriptor.elementParam!,
          `${descriptor.path}.${i}`
        );
        leaves.push(...collectLeaves([element], getCount));
      }
    } else {
      leaves.push(descriptor);
    }
  }
  return leaves;
}

/** Validate a leaf value. Returns an error message, or null when valid. */
export function validateLeaf(
  descriptor: FieldDescriptor,
  value: string
): string | null {
  const v = value.trim();
  // Empty string is a legitimate value for string params.
  if (descriptor.base === "string") return null;
  if (v === "") return "Required";

  switch (descriptor.base) {
    case "address":
      return isAddress(v) ? null : "Invalid address";
    case "uint": {
      if (!/^\d+$/.test(v)) return "Must be a positive integer";
      const max = 2n ** BigInt(descriptor.size ?? 256) - 1n;
      return BigInt(v) <= max ? null : `Exceeds uint${descriptor.size} range`;
    }
    case "int": {
      if (!/^-?\d+$/.test(v)) return "Must be an integer";
      const half = 2n ** BigInt((descriptor.size ?? 256) - 1);
      const n = BigInt(v);
      return n >= -half && n < half
        ? null
        : `Out of int${descriptor.size} range`;
    }
    case "bool":
      return v === "true" || v === "false" ? null : "Choose true or false";
    case "bytes": {
      if (!/^0x[0-9a-fA-F]*$/.test(v)) return "Must be 0x-prefixed hex";
      if (descriptor.size !== undefined) {
        return v.length === 2 + descriptor.size * 2
          ? null
          : `Must be exactly ${descriptor.size} bytes (${2 + descriptor.size * 2} chars)`;
      }
      return v.length % 2 === 0 ? null : "Hex must have an even length";
    }
    case "json": {
      try {
        JSON.parse(v);
        return null;
      } catch {
        return "Must be valid JSON";
      }
    }
    default:
      return null;
  }
}

/** Validate a decimal native-token amount (payable value field). */
export function validateNativeAmount(value: string): string | null {
  const v = value.trim();
  if (v === "") return null; // optional — empty means 0
  return /^\d+(\.\d+)?$/.test(v) ? null : "Must be a decimal amount";
}
