import type { ContractInvariant, ContractInvariantRule } from "@/lib/testing/contract-types";

/**
 * Authoring shape for the invariant form.
 *
 * The panel offers single-probe rules only. Multi-probe rules such as
 * `sum-equals` are supported by the engine and the schema, but composing them
 * needs a richer editor than a one-line form should pretend to be.
 */
export type RuleForm = {
  name: string;
  signature: string;
  rule: "monotonic-up" | "monotonic-down" | "unchanged" | "at-most" | "at-least" | "is-true" | "is-false";
  operand: string;
};

type BuildResult =
  | { ok: true; rule: ContractInvariantRule }
  | { ok: false; error: string };

const DECIMAL = /^-?\d+(\.\d+)?$/;

function numericOperand(operand: string): BuildResult | string {
  const trimmed = operand.trim();
  if (!DECIMAL.test(trimmed)) return { ok: false, error: "Enter a plain decimal number" };
  return trimmed;
}

export const RULE_OPTIONS: Array<{
  value: RuleForm["rule"];
  label: string;
  /** Placeholder when the rule needs a comparison value; absent when it does not. */
  needsOperand?: string;
  build: (form: RuleForm) => BuildResult;
}> = [
  {
    value: "monotonic-up",
    label: "Never decreases",
    build: () => ({ ok: true, rule: { kind: "monotonic", probe: "probe", direction: "non-decreasing" } }),
  },
  {
    value: "monotonic-down",
    label: "Never increases",
    build: () => ({ ok: true, rule: { kind: "monotonic", probe: "probe", direction: "non-increasing" } }),
  },
  {
    value: "unchanged",
    label: "Never changes",
    build: () => ({ ok: true, rule: { kind: "unchanged", probe: "probe" } }),
  },
  {
    value: "at-most",
    label: "Stays at most",
    needsOperand: "e.g. 1000000",
    build: (form) => {
      const operand = numericOperand(form.operand);
      if (typeof operand !== "string") return operand;
      return { ok: true, rule: { kind: "compare", left: "probe", operator: "<=", right: `=${operand}` } };
    },
  },
  {
    value: "at-least",
    label: "Stays at least",
    needsOperand: "e.g. 0",
    build: (form) => {
      const operand = numericOperand(form.operand);
      if (typeof operand !== "string") return operand;
      return { ok: true, rule: { kind: "compare", left: "probe", operator: ">=", right: `=${operand}` } };
    },
  },
  {
    value: "is-true",
    label: "Stays true",
    build: () => ({ ok: true, rule: { kind: "boolean", probe: "probe", expected: true } }),
  },
  {
    value: "is-false",
    label: "Stays false",
    build: () => ({ ok: true, rule: { kind: "boolean", probe: "probe", expected: false } }),
  },
];

/** Human-readable summary of a stored invariant, for the list row. */
export function describeInvariant(invariant: ContractInvariant): string {
  const probe = invariant.probes[0]?.functionSignature ?? "probe";
  const { rule } = invariant;
  switch (rule.kind) {
    case "monotonic":
      return `${probe} ${rule.direction === "non-decreasing" ? "never decreases" : "never increases"}`;
    case "unchanged":
      return `${probe} never changes`;
    case "boolean":
      return `${probe} stays ${rule.expected}`;
    case "compare":
      return `${probe} ${rule.operator} ${rule.right.replace(/^=/, "")}`;
    case "equals":
      return `${rule.left} equals ${rule.right.replace(/^=/, "")}`;
    case "sum-equals":
      return `${rule.addends.join(" + ")} equals ${rule.total}`;
  }
}
