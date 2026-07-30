import { describe, expect, test } from "vitest";
import type { ContractInvariant } from "@/lib/testing/contract-types";
import { describeInvariant, RULE_OPTIONS, type RuleForm } from "./invariant-form";

function form(overrides: Partial<RuleForm> = {}): RuleForm {
  return { name: "", signature: "totalSupply()", rule: "monotonic-up", operand: "", ...overrides };
}

function build(rule: RuleForm["rule"], operand = "") {
  const option = RULE_OPTIONS.find((entry) => entry.value === rule);
  if (!option) throw new Error(`unknown rule ${rule}`);
  return option.build(form({ rule, operand }));
}

describe("RULE_OPTIONS", () => {
  test("every option builds a rule the engine understands", () => {
    for (const option of RULE_OPTIONS) {
      const result = option.build(form({ rule: option.value, operand: "100" }));
      expect(result.ok, option.value).toBe(true);
    }
  });

  test("directional rules map to the right engine rule", () => {
    expect(build("monotonic-up")).toEqual({
      ok: true,
      rule: { kind: "monotonic", probe: "probe", direction: "non-decreasing" },
    });
    expect(build("monotonic-down")).toEqual({
      ok: true,
      rule: { kind: "monotonic", probe: "probe", direction: "non-increasing" },
    });
  });

  test("comparison rules encode the operand as a literal", () => {
    expect(build("at-most", "1000")).toEqual({
      ok: true,
      rule: { kind: "compare", left: "probe", operator: "<=", right: "=1000" },
    });
    expect(build("at-least", "0")).toEqual({
      ok: true,
      rule: { kind: "compare", left: "probe", operator: ">=", right: "=0" },
    });
  });

  test("a non-numeric operand is rejected rather than silently coerced", () => {
    const result = build("at-most", "lots");

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("decimal");
  });

  test("boolean rules carry the expected value", () => {
    expect(build("is-false")).toEqual({
      ok: true,
      rule: { kind: "boolean", probe: "probe", expected: false },
    });
  });
});

describe("describeInvariant", () => {
  function invariant(rule: ContractInvariant["rule"]): ContractInvariant {
    return {
      id: "i",
      name: "n",
      enabled: true,
      probes: [{ key: "probe", functionSignature: "totalSupply()", inputs: {} }],
      rule,
    };
  }

  test("summarises each rule kind readably", () => {
    expect(describeInvariant(invariant({ kind: "monotonic", probe: "probe", direction: "non-decreasing" })))
      .toBe("totalSupply() never decreases");
    expect(describeInvariant(invariant({ kind: "unchanged", probe: "probe" })))
      .toBe("totalSupply() never changes");
    expect(describeInvariant(invariant({ kind: "boolean", probe: "probe", expected: false })))
      .toBe("totalSupply() stays false");
  });

  test("strips the literal marker so the summary reads naturally", () => {
    expect(describeInvariant(invariant({ kind: "compare", left: "probe", operator: "<=", right: "=1000" })))
      .toBe("totalSupply() <= 1000");
  });

  test("covers multi-probe rules the form cannot yet author", () => {
    expect(describeInvariant(invariant({ kind: "sum-equals", addends: ["a", "b"], total: "t" })))
      .toBe("a + b equals t");
  });
});
