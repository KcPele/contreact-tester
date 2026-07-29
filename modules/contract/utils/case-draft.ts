import type { FieldDescriptor } from "../types";
import { buildField, collectLeaves } from "./abi-form";
import type { CountReader, ValueReader } from "./coerce";

export type CaseInputSnapshot = {
  /** Leaf-path → raw input string, ready for `ContractTestCase.inputs`. */
  inputs: Record<string, string>;
  /** Dynamic-array path → row count, ready for `ContractTestCase.arrayCounts`. */
  arrayCounts: Record<string, number>;
};

function collectArrayCounts(
  descriptors: FieldDescriptor[],
  getCount: CountReader,
  out: Record<string, number>
): void {
  for (const descriptor of descriptors) {
    if (descriptor.base === "tuple") {
      collectArrayCounts(descriptor.components ?? [], getCount, out);
    } else if (descriptor.base === "array") {
      if (descriptor.fixedLength === undefined) {
        out[descriptor.path] = getCount(descriptor.path);
      }
      const count = descriptor.fixedLength ?? getCount(descriptor.path);
      for (let i = 0; i < count; i++) {
        const element = buildField(
          descriptor.elementParam!,
          `${descriptor.path}.${i}`
        );
        collectArrayCounts([element], getCount, out);
      }
    }
  }
}

/**
 * Snapshot the ABI form's current values as stored test-case inputs.
 * Scalar values are trimmed the way `coerceField` reads them; string
 * parameters keep their raw text because whitespace is meaningful there.
 */
export function buildCaseInputs(
  descriptors: FieldDescriptor[],
  getValue: ValueReader,
  getCount: CountReader
): CaseInputSnapshot {
  const inputs: Record<string, string> = {};
  for (const leaf of collectLeaves(descriptors, getCount)) {
    const raw = getValue(leaf.path);
    inputs[leaf.path] = leaf.base === "string" ? raw : raw.trim();
  }
  const arrayCounts: Record<string, number> = {};
  collectArrayCounts(descriptors, getCount, arrayCounts);
  return { inputs, arrayCounts };
}
