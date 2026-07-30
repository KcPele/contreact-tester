import type { Abi, AbiFunction } from "viem";
import { toFunctionSignature } from "viem";
import {
  buildField,
  buildFields,
  collectLeaves,
  MAX_NESTING_DEPTH,
} from "@/modules/contract/utils/abi-form";
import type { FieldDescriptor } from "@/modules/contract/types";
import { stableHash } from "@/lib/swagger/hash";
import type {
  ContractAssertion,
  ContractTestCase,
  ContractValueType,
} from "./contract-types";

/** Fixed non-owner identity for access-control probes — never a real account. */
export const NON_OWNER_PROBE_ADDRESS = "0x000000000000000000000000000000000000dEaD";
/** Native amount offered by payable probes. */
export const PAYABLE_PROBE_VALUE = "0.0001";
/** Row count used by array-length probes. */
export const MAX_ARRAY_PROBE_LENGTH = 3;
/** Hard cap so a huge ABI cannot flood the case list. */
export const MAX_GENERATED_CASES = 250;

export type ContractGeneratedCaseKind =
  | "view-snapshot"
  | "boundary-zero-address"
  | "boundary-uint-max"
  | "boundary-empty"
  | "boundary-array-length"
  | "access-control-probe"
  | "payable-probe"
  | "abi-surface";

export type ContractGeneratedSkip = {
  kind: ContractGeneratedCaseKind;
  signature: string;
  reason: string;
};

export type ContractRiskFinding = {
  severity: "info" | "warning";
  message: string;
};

export type GenerateContractCasesResult = {
  cases: ContractTestCase[];
  skipped: ContractGeneratedSkip[];
  findings: ContractRiskFinding[];
};

const GENERATED_AT = new Date(0).toISOString();

function caseId(contractId: string, key: string): string {
  return `contract-generated-${stableHash(`${contractId}:${key}`)}`;
}

function assertionId(forCaseId: string, key: string): string {
  return `contract-assertion-${stableHash(`${forCaseId}:${key}`)}`;
}

function makeAssertion(
  forCaseId: string,
  key: string,
  value: Omit<ContractAssertion, "id" | "enabled" | "label"> & { label?: string }
): ContractAssertion {
  return {
    ...value,
    id: assertionId(forCaseId, key),
    label: value.label ?? value.kind,
    enabled: true,
  } as ContractAssertion;
}

function makeCase(
  contractId: string,
  key: string,
  name: string,
  signature: string,
  init: Pick<ContractTestCase, "mode" | "caller"> & Partial<ContractTestCase>
): ContractTestCase {
  return {
    id: caseId(contractId, key),
    contractId,
    name,
    enabled: true,
    functionSignature: signature,
    inputs: {},
    arrayCounts: {},
    blockTag: "latest",
    assertions: [],
    source: "generated",
    createdAt: GENERATED_AT,
    updatedAt: GENERATED_AT,
    ...init,
  };
}

/* ------------------------------------------------------------------------ */
/* Input building — deterministic defaults with per-path overrides.          */
/* ------------------------------------------------------------------------ */

function defaultLeafValue(descriptor: FieldDescriptor): string {
  switch (descriptor.base) {
    case "address":
      return NON_OWNER_PROBE_ADDRESS;
    case "uint":
    case "int":
      return "1";
    case "bool":
      return "true";
    case "string":
      return "";
    case "bytes":
      // Dynamic bytes default to non-empty so the empty-bytes boundary is
      // distinguishable from a default case.
      return descriptor.size !== undefined ? `0x${"00".repeat(descriptor.size)}` : "0x1234";
    case "json":
      return "{}";
    default:
      return "";
  }
}

type InputOverrides = {
  values?: Map<string, string>;
  counts?: Map<string, number>;
};

function buildInputSet(
  descriptors: FieldDescriptor[],
  overrides: InputOverrides = {}
): { inputs: Record<string, string>; arrayCounts: Record<string, number>; truncated: boolean } {
  const inputs: Record<string, string> = {};
  const arrayCounts: Record<string, number> = {};
  let truncated = false;

  const walk = (nodes: FieldDescriptor[], depth: number) => {
    for (const node of nodes) {
      if (node.base === "tuple") {
        if (depth >= MAX_NESTING_DEPTH) {
          truncated = true;
          continue;
        }
        walk(node.components ?? [], depth + 1);
      } else if (node.base === "array") {
        if (depth >= MAX_NESTING_DEPTH) {
          truncated = true;
          continue;
        }
        const count = overrides.counts?.get(node.path) ?? node.fixedLength ?? 1;
        if (node.fixedLength === undefined) arrayCounts[node.path] = count;
        for (let i = 0; i < count; i += 1) {
          walk([buildField(node.elementParam!, `${node.path}.${i}`)], depth + 1);
        }
      } else {
        inputs[node.path] = overrides.values?.get(node.path) ?? defaultLeafValue(node);
      }
    }
  };

  walk(descriptors, 0);
  return { inputs, arrayCounts, truncated };
}

/* ------------------------------------------------------------------------ */
/* Boundary detection.                                                        */
/* ------------------------------------------------------------------------ */

function leavesOf(descriptors: FieldDescriptor[]): FieldDescriptor[] {
  return collectLeaves(descriptors, () => 1);
}

function maxUint(descriptor: FieldDescriptor): string {
  const size = BigInt(descriptor.size ?? 256);
  return descriptor.base === "int"
    ? (2n ** (size - 1n) - 1n).toString()
    : (2n ** size - 1n).toString();
}

function hasDynamicArray(descriptors: FieldDescriptor[]): boolean {
  return descriptors.some((node) => {
    if (node.base === "array") {
      if (node.fixedLength === undefined) return true;
      return hasDynamicArray([buildField(node.elementParam!, `${node.path}.0`)]);
    }
    if (node.base === "tuple") return hasDynamicArray(node.components ?? []);
    return false;
  });
}

function firstDynamicArrayPath(descriptors: FieldDescriptor[]): string | undefined {
  for (const node of descriptors) {
    if (node.base === "array") {
      if (node.fixedLength === undefined) return node.path;
      const nested = firstDynamicArrayPath([buildField(node.elementParam!, `${node.path}.0`)]);
      if (nested) return nested;
    } else if (node.base === "tuple") {
      const nested = firstDynamicArrayPath(node.components ?? []);
      if (nested) return nested;
    }
  }
  return undefined;
}

/* ------------------------------------------------------------------------ */
/* Output typing for view snapshots.                                          */
/* ------------------------------------------------------------------------ */

function valueTypeFor(abiType: string): ContractValueType | undefined {
  if (abiType === "address") return "address";
  if (/^u?int/.test(abiType)) return "integer";
  if (abiType === "bool") return "boolean";
  if (abiType === "string") return "string";
  if (/^bytes/.test(abiType)) return "bytes";
  if (abiType.includes("[")) return "array";
  if (abiType.startsWith("tuple")) return "tuple";
  return undefined;
}

function snapshotAssertions(
  forCaseId: string,
  fn: AbiFunction
): ContractAssertion[] {
  const assertions: ContractAssertion[] = [];
  fn.outputs.forEach((output, index) => {
    const valueType = valueTypeFor(output.type);
    if (!valueType) return;
    const multi = fn.outputs.length > 1;
    assertions.push(
      makeAssertion(forCaseId, `type-${index}`, {
        kind: "return-type",
        label: `returns ${valueType}`,
        config: {
          ...(multi ? { path: output.name || String(index) } : {}),
          valueType,
        },
      })
    );
  });
  if (assertions.length === 0) {
    assertions.push(
      makeAssertion(forCaseId, "succeeds", {
        kind: "does-not-revert",
        label: "does not revert",
        config: {},
      })
    );
  }
  return assertions;
}

/* ------------------------------------------------------------------------ */
/* The generator.                                                             */
/* ------------------------------------------------------------------------ */

export function generateContractCases(
  contractId: string,
  abi: Abi
): GenerateContractCasesResult {
  const cases: ContractTestCase[] = [];
  const skipped: ContractGeneratedSkip[] = [];
  const findings: ContractRiskFinding[] = [];

  const fns = abi.filter(
    (item): item is AbiFunction => item.type === "function"
  );
  const isRead = (fn: AbiFunction) =>
    fn.stateMutability === "view" || fn.stateMutability === "pure";
  const reads = fns.filter(isRead);
  const writes = fns.filter((fn) => !isRead(fn));
  const payable = writes.filter((fn) => fn.stateMutability === "payable");

  const push = (testCase: ContractTestCase) => {
    if (cases.length >= MAX_GENERATED_CASES) {
      skipped.push({
        kind: "view-snapshot",
        signature: testCase.functionSignature,
        reason: `Generation capped at ${MAX_GENERATED_CASES} cases`,
      });
      return;
    }
    cases.push(testCase);
  };

  // 1. Zero-input view snapshots.
  for (const fn of reads.filter((candidate) => candidate.inputs.length === 0)) {
    const signature = toFunctionSignature(fn);
    const id = caseId(contractId, `view-snapshot:${signature}`);
    push(
      makeCase(contractId, `view-snapshot:${signature}`, `${signature} reads successfully`, signature, {
        mode: "read",
        caller: { kind: "anonymous" },
        assertions: snapshotAssertions(id, fn),
      })
    );
  }

  // 2. Boundary cases for reads with inputs.
  for (const fn of reads.filter((candidate) => candidate.inputs.length > 0)) {
    const signature = toFunctionSignature(fn);
    const descriptors = buildFields(fn);
    const leaves = leavesOf(descriptors);
    const id = caseId(contractId, `boundary:${signature}`);
    const base = {
      mode: "read" as const,
      caller: { kind: "anonymous" as const },
      assertions: snapshotAssertions(id, fn),
    };

    const addressLeaf = leaves.find((leaf) => leaf.base === "address");
    if (addressLeaf) {
      const built = buildInputSet(descriptors, {
        values: new Map([[addressLeaf.path, "0x0000000000000000000000000000000000000000"]]),
      });
      push(makeCase(contractId, `boundary:${signature}:zero-address`,
        `${signature} — zero address`, signature, { ...base, inputs: built.inputs, arrayCounts: built.arrayCounts }));
    }

    const uintLeaf = leaves.find((leaf) => leaf.base === "uint" || leaf.base === "int");
    if (uintLeaf) {
      const built = buildInputSet(descriptors, {
        values: new Map([[uintLeaf.path, maxUint(uintLeaf)]]),
      });
      push(makeCase(contractId, `boundary:${signature}:uint-max`,
        `${signature} — maximum ${uintLeaf.abiType}`, signature, { ...base, inputs: built.inputs, arrayCounts: built.arrayCounts }));
    }

    if (hasDynamicArray(descriptors) || leaves.some((leaf) => leaf.base === "bytes" && leaf.size === undefined)) {
      const counts = new Map<string, number>();
      const arrayPath = firstDynamicArrayPath(descriptors);
      if (arrayPath) counts.set(arrayPath, 0);
      const built = buildInputSet(descriptors, { counts });
      push(makeCase(contractId, `boundary:${signature}:empty`,
        `${signature} — empty inputs`, signature, { ...base, inputs: built.inputs, arrayCounts: built.arrayCounts }));
    }

    const arrayPath = firstDynamicArrayPath(descriptors);
    if (arrayPath) {
      const built = buildInputSet(descriptors, {
        counts: new Map([[arrayPath, MAX_ARRAY_PROBE_LENGTH]]),
      });
      push(makeCase(contractId, `boundary:${signature}:array-length`,
        `${signature} — ${MAX_ARRAY_PROBE_LENGTH}-row array`, signature, { ...base, inputs: built.inputs, arrayCounts: built.arrayCounts }));
    }

    if (buildInputSet(descriptors).truncated) {
      skipped.push({
        kind: "boundary-empty",
        signature,
        reason: `Inputs nested deeper than ${MAX_NESTING_DEPTH} levels are not addressed by boundary generation`,
      });
    }
  }

  // 3. Access-control probes on every state-changing function.
  for (const fn of writes) {
    const signature = toFunctionSignature(fn);
    const descriptors = buildFields(fn);
    const built = buildInputSet(descriptors);
    push(
      makeCase(contractId, `access-control:${signature}`,
        `${signature} reverts for a non-owner`, signature, {
          mode: "simulate",
          caller: { kind: "impersonated", address: NON_OWNER_PROBE_ADDRESS },
          inputs: built.inputs,
          arrayCounts: built.arrayCounts,
          assertions: [
            makeAssertion(caseId(contractId, `access-control:${signature}`), "reverts", {
              kind: "reverts",
              label: "reverts for a non-owner caller",
              config: {},
            }),
          ],
        })
    );
  }

  // 4. Payable value probes — disabled pending review.
  for (const fn of payable) {
    const signature = toFunctionSignature(fn);
    const built = buildInputSet(buildFields(fn));
    push(
      makeCase(contractId, `payable:${signature}`,
        `${signature} accepts value (review)`, signature, {
          mode: "simulate",
          caller: { kind: "impersonated", address: NON_OWNER_PROBE_ADDRESS },
          inputs: built.inputs,
          arrayCounts: built.arrayCounts,
          value: PAYABLE_PROBE_VALUE,
          enabled: false,
          assertions: [
            makeAssertion(caseId(contractId, `payable:${signature}`), "accepts-value", {
              kind: "does-not-revert",
              label: "accepts a small native value",
              config: {},
            }),
          ],
        })
    );
  }

  // 5. One ABI-surface case pinning every function — drift detection for the
  // registered ABI itself.
  const anchor = reads.find((fn) => fn.inputs.length === 0);
  if (anchor) {
    const anchorSignature = toFunctionSignature(anchor);
    const id = caseId(contractId, "abi-surface");
    const assertions: ContractAssertion[] = fns.flatMap((fn, index) => {
      const signature = toFunctionSignature(fn);
      const surface = [
        makeAssertion(id, `exists-${index}`, {
          kind: "abi-function-exists",
          label: `${signature} exists`,
          config: { signature },
        }),
      ];
      if (!isRead(fn)) {
        surface.push(
          makeAssertion(id, `mutability-${index}`, {
            kind: "abi-function-mutability",
            label: `${signature} stays ${fn.stateMutability ?? "nonpayable"}`,
            config: {
              signature,
              expected: (fn.stateMutability ?? "nonpayable") as "nonpayable" | "payable",
            },
          })
        );
      }
      return surface;
    });
    push(
      makeCase(contractId, "abi-surface", "ABI surface pins", anchorSignature, {
        mode: "read",
        caller: { kind: "anonymous" },
        assertions,
      })
    );
  } else if (fns.length > 0) {
    skipped.push({
      kind: "abi-surface",
      signature: "",
      reason: "No zero-input view function to anchor ABI-surface pins",
    });
  }

  // Findings.
  const eventCount = abi.filter((item) => item.type === "event").length;
  if (writes.length > 0 && eventCount === 0) {
    findings.push({
      severity: "warning",
      message: `${writes.length} state-changing function${writes.length === 1 ? "" : "s"} but no events declared — state changes will be unobservable in receipts`,
    });
  }
  const accessSurface = ["owner", "getRoleAdmin", "hasRole", "DEFAULT_ADMIN_ROLE", "authority", "getOwner"];
  if (writes.length > 0 && !fns.some((fn) => accessSurface.includes(fn.name))) {
    findings.push({
      severity: "info",
      message: "No conventional access-control surface (owner / hasRole / authority) — access-control probes may fail legitimately; review them before trusting the suite",
    });
  }
  const proxySignals = ["implementation", "proxiableUUID", "upgradeTo", "upgradeToAndCall"];
  if (fns.some((fn) => proxySignals.includes(fn.name))) {
    findings.push({
      severity: "info",
      message: "Proxy pattern detected — tests target the proxy address; make sure the registered ABI matches the current implementation",
    });
  }

  return { cases, skipped, findings };
}
