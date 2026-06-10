import { parseEther } from "viem";
import type { FieldDescriptor } from "../types";
import { buildField } from "./abi-form";

export type ValueReader = (path: string) => string;
export type CountReader = (path: string) => number;

/**
 * Convert validated input strings into the argument viem expects for one
 * descriptor node. Recurses through tuples and arrays.
 */
export function coerceField(
  descriptor: FieldDescriptor,
  getValue: ValueReader,
  getCount: CountReader
): unknown {
  switch (descriptor.base) {
    case "uint":
    case "int":
      return BigInt(getValue(descriptor.path).trim());
    case "bool":
      return getValue(descriptor.path).trim() === "true";
    case "address":
    case "bytes":
      return getValue(descriptor.path).trim();
    case "string":
      return getValue(descriptor.path);
    case "json":
      return JSON.parse(getValue(descriptor.path));
    case "tuple": {
      const components = descriptor.components ?? [];
      const named = components.every((c) => !/\.\d+$/.test(c.path));
      if (named) {
        const out: Record<string, unknown> = {};
        for (const component of components) {
          const key = component.path.split(".").at(-1)!;
          out[key] = coerceField(component, getValue, getCount);
        }
        return out;
      }
      return components.map((c) => coerceField(c, getValue, getCount));
    }
    case "array": {
      const count =
        descriptor.fixedLength ?? getCount(descriptor.path) ?? 1;
      const rows: unknown[] = [];
      for (let i = 0; i < count; i++) {
        const element = buildField(
          descriptor.elementParam!,
          `${descriptor.path}.${i}`
        );
        rows.push(coerceField(element, getValue, getCount));
      }
      return rows;
    }
  }
}

export function coerceArgs(
  descriptors: FieldDescriptor[],
  getValue: ValueReader,
  getCount: CountReader
): unknown[] {
  return descriptors.map((d) => coerceField(d, getValue, getCount));
}

/** Decimal native amount → wei. Empty string means 0. */
export function coerceNativeAmount(value: string): bigint {
  const v = value.trim();
  return v === "" ? 0n : parseEther(v);
}
