import type { Abi } from "viem";
import { jsonSafeEvidence } from "./assertion-values";
import {
  chainValueEquals,
  compareDecimals,
  normalizeChainValue,
  parseDecimal,
} from "./contract-values";
import type {
  ContractInvariant,
  ContractInvariantProbeResult,
  ContractInvariantRule,
} from "./contract-types";
import type { AssertionResult } from "./types";

/**
 * Invariant evaluation.
 *
 * An invariant is a property that must hold after *every* step of a contract
 * suite — "the sum of tracked balances equals totalSupply()", "paused() stays
 * false", "totalSupply never decreases". This is the idea worth transferring
 * from Foundry/Echidna, and it is entirely achievable ABI-only: each probe is a
 * plain `view` call, and the rule is a comparison over the decoded results.
 *
 * Evaluation is pure. The runner performs the reads and hands the decoded
 * values here, so every rule is testable without a chain.
 */

export type InvariantHistory = {
  /** First observed value per probe key, captured before the first step. */
  baseline: Map<string, unknown>;
  /** Value seen at the previous step, for monotonicity. */
  previous: Map<string, unknown>;
};

export function createInvariantHistory(): InvariantHistory {
  return { baseline: new Map(), previous: new Map() };
}

function probeValue(
  probes: readonly ContractInvariantProbeResult[],
  key: string
): { ok: true; value: unknown } | { ok: false; reason: string } {
  const probe = probes.find((entry) => entry.key === key);
  if (!probe) return { ok: false, reason: `Probe "${key}" was not read` };
  if (probe.error) return { ok: false, reason: `Probe "${key}" failed: ${probe.error}` };
  return { ok: true, value: probe.value };
}

/**
 * A rule operand is either a probe key or a literal decimal. Literals let a
 * rule say "totalSupply() <= 1000000" without inventing a second probe.
 */
function operandValue(
  probes: readonly ContractInvariantProbeResult[],
  operand: string
): { ok: true; value: unknown } | { ok: false; reason: string } {
  if (operand.startsWith("=")) return { ok: true, value: operand.slice(1) };
  return probeValue(probes, operand);
}

/** Narrows an unknown decoded value to something the decimal helpers accept. */
function decimalOperand(value: unknown): string | number | bigint | undefined {
  if (typeof value === "bigint" || typeof value === "number") return value;
  if (typeof value === "string") return value;
  return undefined;
}

function compare(a: unknown, b: unknown): -1 | 0 | 1 | undefined {
  const left = decimalOperand(a);
  const right = decimalOperand(b);
  if (left === undefined || right === undefined) return undefined;
  return compareDecimals(left, right) ?? undefined;
}

/** Whole-number sum; fractional or non-decimal operands are rejected. */
function sum(values: readonly unknown[]): bigint | undefined {
  let total = 0n;
  for (const value of values) {
    const operand = decimalOperand(value);
    if (operand === undefined) return undefined;
    const parts = parseDecimal(operand);
    if (!parts || parts.frac !== "") return undefined;
    total += BigInt((parts.negative ? "-" : "") + parts.int);
  }
  return total;
}

const OPERATOR_LABEL: Record<string, string> = {
  "<": "less than",
  "<=": "at most",
  ">": "greater than",
  ">=": "at least",
};

function result(
  invariant: ContractInvariant,
  passed: boolean,
  message: string,
  expected?: unknown,
  actual?: unknown
): AssertionResult {
  return {
    assertionId: invariant.id,
    // Prefixed so a broken invariant is unmistakable in a report that also
    // carries ordinary per-case assertions.
    label: `Invariant: ${invariant.name}`,
    kind: "contract-invariant",
    passed,
    // Chain values are normalised exactly as ordinary contract assertions do:
    // a raw bigint would crash every JSON, HTML, and JUnit reporter.
    ...(expected !== undefined
      ? { expected: jsonSafeEvidence(normalizeChainValue(expected)) }
      : {}),
    ...(actual !== undefined
      ? { actual: jsonSafeEvidence(normalizeChainValue(actual)) }
      : {}),
    message,
  };
}

function evaluateRule(
  invariant: ContractInvariant,
  rule: ContractInvariantRule,
  probes: readonly ContractInvariantProbeResult[],
  history: InvariantHistory
): AssertionResult {
  switch (rule.kind) {
    case "equals":
    case "compare": {
      const left = operandValue(probes, rule.left);
      if (!left.ok) return result(invariant, false, left.reason);
      const right = operandValue(probes, rule.right);
      if (!right.ok) return result(invariant, false, right.reason);
      const comparison = compare(left.value, right.value);
      if (comparison === undefined) {
        return result(
          invariant,
          false,
          "Both sides must be numeric to compare",
          right.value,
          left.value
        );
      }
      if (rule.kind === "equals") {
        return result(
          invariant,
          comparison === 0,
          comparison === 0
            ? `${rule.left} equals ${rule.right}`
            : `Expected ${rule.left} to equal ${rule.right}`,
          right.value,
          left.value
        );
      }
      const passed =
        rule.operator === "<" ? comparison < 0
        : rule.operator === "<=" ? comparison <= 0
        : rule.operator === ">" ? comparison > 0
        : comparison >= 0;
      return result(
        invariant,
        passed,
        passed
          ? `${rule.left} is ${OPERATOR_LABEL[rule.operator]} ${rule.right}`
          : `Expected ${rule.left} to be ${OPERATOR_LABEL[rule.operator]} ${rule.right}`,
        right.value,
        left.value
      );
    }

    case "sum-equals": {
      const addends: unknown[] = [];
      for (const key of rule.addends) {
        const entry = probeValue(probes, key);
        if (!entry.ok) return result(invariant, false, entry.reason);
        addends.push(entry.value);
      }
      const total = probeValue(probes, rule.total);
      if (!total.ok) return result(invariant, false, total.reason);
      const added = sum(addends);
      const expected = sum([total.value]);
      if (added === undefined || expected === undefined) {
        return result(invariant, false, "Sum rules require whole numeric values");
      }
      const passed = added === expected;
      return result(
        invariant,
        passed,
        passed
          ? `Sum of ${rule.addends.join(" + ")} equals ${rule.total}`
          : `Expected ${rule.addends.join(" + ")} to equal ${rule.total}`,
        String(expected),
        String(added)
      );
    }

    case "boolean": {
      const probe = probeValue(probes, rule.probe);
      if (!probe.ok) return result(invariant, false, probe.reason);
      if (typeof probe.value !== "boolean") {
        return result(invariant, false, `${rule.probe} is not a boolean`, rule.expected, probe.value);
      }
      const passed = probe.value === rule.expected;
      return result(
        invariant,
        passed,
        passed
          ? `${rule.probe} is ${rule.expected}`
          : `Expected ${rule.probe} to be ${rule.expected}`,
        rule.expected,
        probe.value
      );
    }

    case "unchanged": {
      const probe = probeValue(probes, rule.probe);
      if (!probe.ok) return result(invariant, false, probe.reason);
      const baseline = history.baseline.get(rule.probe);
      if (baseline === undefined) {
        // First observation establishes the baseline; nothing to violate yet.
        return result(invariant, true, `${rule.probe} baseline recorded`);
      }
      const comparison = compare(probe.value, baseline);
      const passed = comparison === undefined
        ? chainValueEquals(probe.value, baseline)
        : comparison === 0;
      return result(
        invariant,
        passed,
        passed
          ? `${rule.probe} is unchanged`
          : `Expected ${rule.probe} to stay at its starting value`,
        baseline,
        probe.value
      );
    }

    case "monotonic": {
      const probe = probeValue(probes, rule.probe);
      if (!probe.ok) return result(invariant, false, probe.reason);
      const previous = history.previous.get(rule.probe);
      if (previous === undefined) {
        return result(invariant, true, `${rule.probe} baseline recorded`);
      }
      const comparison = compare(probe.value, previous);
      if (comparison === undefined) {
        return result(invariant, false, `${rule.probe} is not numeric`, previous, probe.value);
      }
      const passed = rule.direction === "non-decreasing" ? comparison >= 0 : comparison <= 0;
      return result(
        invariant,
        passed,
        passed
          ? `${rule.probe} is ${rule.direction}`
          : `Expected ${rule.probe} to be ${rule.direction}`,
        previous,
        probe.value
      );
    }
  }
}

/**
 * Evaluates every enabled invariant against one step's probe readings and
 * updates the history. Returns one `AssertionResult` per invariant so the
 * existing report surface renders them with no special handling.
 */
export function evaluateInvariants(
  invariants: readonly ContractInvariant[],
  probes: readonly ContractInvariantProbeResult[],
  history: InvariantHistory
): AssertionResult[] {
  const results: AssertionResult[] = [];
  for (const invariant of invariants) {
    if (!invariant.enabled) continue;
    results.push(evaluateRule(invariant, invariant.rule, probes, history));
  }
  // History updates after evaluation so a rule always compares against the
  // previous step, never against the value it just read.
  for (const probe of probes) {
    if (probe.error) continue;
    if (!history.baseline.has(probe.key)) history.baseline.set(probe.key, probe.value);
    history.previous.set(probe.key, probe.value);
  }
  return results;
}

/** Every probe an enabled invariant set needs, de-duplicated by key. */
export function requiredProbes(
  invariants: readonly ContractInvariant[]
): ContractInvariant["probes"] {
  const byKey = new Map<string, ContractInvariant["probes"][number]>();
  for (const invariant of invariants) {
    if (!invariant.enabled) continue;
    for (const probe of invariant.probes) {
      if (!byKey.has(probe.key)) byKey.set(probe.key, probe);
    }
  }
  return [...byKey.values()];
}

/** Signatures referenced by probes that the ABI no longer exposes. */
export function missingProbeFunctions(
  invariants: readonly ContractInvariant[],
  abi: Abi,
  hasFunction: (abi: Abi, signature: string) => boolean
): string[] {
  const missing = new Set<string>();
  for (const probe of requiredProbes(invariants)) {
    if (!hasFunction(abi, probe.functionSignature)) missing.add(probe.functionSignature);
  }
  return [...missing].sort();
}
