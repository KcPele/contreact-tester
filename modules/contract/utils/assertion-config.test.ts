import { describe, expect, test } from "vitest";
import {
  buildContractAssertion,
  fieldValuesFromConfig,
  interpretJsonValue,
} from "./assertion-config";

describe("interpretJsonValue", () => {
  test("parses JSON scalars and structures", () => {
    expect(interpretJsonValue("1000")).toBe(1000);
    expect(interpretJsonValue("true")).toBe(true);
    expect(interpretJsonValue('"quoted"')).toBe("quoted");
    expect(interpretJsonValue('{"a":1}')).toEqual({ a: 1 });
    expect(interpretJsonValue("[1,2]")).toEqual([1, 2]);
  });

  test("keeps unsafe integers as strings so precision survives", () => {
    const big = "115792089237316195423570985008687907853269984665640564039457584007913129639935";
    expect(interpretJsonValue(big)).toBe(big);
  });

  test("keeps non-JSON text as a string", () => {
    expect(interpretJsonValue("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c")).toBe(
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c"
    );
    expect(interpretJsonValue("hello world")).toBe("hello world");
  });
});

describe("buildContractAssertion", () => {
  test("builds a validated assertion from field values", () => {
    const result = buildContractAssertion("return-equals", "returns 1000", {
      path: "0",
      value: "1000",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.assertion.kind).toBe("return-equals");
      expect(result.assertion.config).toEqual({ path: "0", value: 1000 });
    }
  });

  test("keeps uint256 expectations as strings", () => {
    const big = "20000000000000000000000000000";
    const result = buildContractAssertion("return-equals", "big", { value: big });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.assertion.config).toEqual({ value: big });
  });

  test("rejects a bad decimal with the field label in the error", () => {
    const result = buildContractAssertion("return-numeric-gt", "x", { value: "1e3" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("Bound");
  });

  test("assembles a state-delta target from its two fields", () => {
    const result = buildContractAssertion("state-delta-equals", "supply stable", {
      targetKind: "native-balance",
      targetValue: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      delta: "-0.5",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.assertion.config).toEqual({
        target: {
          kind: "native-balance",
          address: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
        },
        delta: "-0.5",
      });
    }
  });

  test("surfaces schema errors such as a bad native-balance address", () => {
    const result = buildContractAssertion("state-delta-direction", "x", {
      targetKind: "native-balance",
      targetValue: "0x1234",
      direction: "increases",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("address");
  });

  test("rejects invalid JSON in json fields and empty required text", () => {
    const badJson = buildContractAssertion("revert-error-args", "x", {
      name: "InsufficientBalance",
      args: "{ not json",
    });
    expect(badJson.ok).toBe(false);

    const emptyName = buildContractAssertion("event-emitted", "x", { name: " " });
    expect(emptyName.ok).toBe(false);
  });

  test("splits list inputs and drops optional empty fields", () => {
    const result = buildContractAssertion("event-sequence", "order", {
      names: "Approval, Transfer",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.assertion.config).toEqual({ names: ["Approval", "Transfer"] });

    const noOccurrence = buildContractAssertion("event-arg-equals", "x", {
      name: "Transfer",
      arg: "to",
      value: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      occurrence: "",
    });
    expect(noOccurrence.ok).toBe(true);
    if (noOccurrence.ok) {
      expect(noOccurrence.assertion.config).not.toHaveProperty("occurrence");
    }
  });
});

describe("fieldValuesFromConfig", () => {
  test("round-trips through buildContractAssertion", () => {
    const original = buildContractAssertion("return-numeric-between", "range", {
      min: "0",
      max: "1000",
      inclusiveMin: true,
      inclusiveMax: false,
    });
    if (!original.ok) throw new Error("setup failed");

    const values = fieldValuesFromConfig(
      "return-numeric-between",
      original.assertion.config as Record<string, unknown>
    );
    expect(values).toEqual({
      path: "",
      min: "0",
      max: "1000",
      inclusiveMin: true,
      inclusiveMax: false,
    });

    const rebuilt = buildContractAssertion("return-numeric-between", "range", values);
    expect(rebuilt.ok).toBe(true);
    if (rebuilt.ok) {
      expect(rebuilt.assertion.config).toEqual(original.assertion.config);
    }
  });

  test("round-trips a state-delta target", () => {
    const values = fieldValuesFromConfig("state-delta-direction", {
      target: { kind: "return-value", signature: "totalSupply()" },
      direction: "increases",
    });
    expect(values.targetKind).toBe("return-value");
    expect(values.targetValue).toBe("totalSupply()");

    const rebuilt = buildContractAssertion("state-delta-direction", "x", values);
    expect(rebuilt.ok).toBe(true);
    if (rebuilt.ok) {
      expect(rebuilt.assertion.config).toEqual({
        target: { kind: "return-value", signature: "totalSupply()" },
        direction: "increases",
      });
    }
  });

  test("produces defaults for a fresh kind", () => {
    const values = fieldValuesFromConfig("gas-under");
    expect(values.max).toBe("100000");
  });
});
