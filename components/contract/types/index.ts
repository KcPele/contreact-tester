import type { AbiFunction, AbiParameter } from "viem";

export type FunctionMeta = {
  fn: AbiFunction;
  /** Canonical signature, e.g. "balanceOf(address)" — unique across overloads. */
  signature: string;
  kind: "read" | "write";
  /** Zero-arg view/pure function, called automatically on page load. */
  autoRead: boolean;
  payable: boolean;
};

export type BaseKind =
  | "address"
  | "uint"
  | "int"
  | "bool"
  | "string"
  | "bytes"
  | "tuple"
  | "array"
  | "json";

export type FieldDescriptor = {
  /** Dot path within the function's inputs, e.g. "0", "1.spender", "2.0". */
  path: string;
  label: string;
  abiType: string;
  base: BaseKind;
  /** Bit size for uint/int, byte size for bytesN. */
  size?: number;
  /** Tuple member descriptors. */
  components?: FieldDescriptor[];
  /** Array element parameter — element descriptors are built per row index. */
  elementParam?: AbiParameter;
  /** Fixed array length (T[k]); undefined for dynamic arrays. */
  fixedLength?: number;
};

export type WriteStatus =
  | "idle"
  | "switching"
  | "simulating"
  | "signing"
  | "confirming"
  | "success"
  | "error";

/** Synthetic field path for the native value of payable functions. */
export const VALUE_FIELD_PATH = "__value";

export function inputKey(
  contractId: string,
  signature: string,
  path: string
): string {
  return `${contractId}:${signature}:${path}`;
}
