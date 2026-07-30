import { describe, expect, test } from "vitest";
import {
  addressEquals,
  chainScalarEquals,
  chainValueEquals,
  compareDecimals,
  decimalEquals,
  decimalToString,
  formatChainValue,
  isAddressLike,
  normalizeChainValue,
  parseDecimal,
  subtractDecimals,
} from "./contract-values";

describe("parseDecimal", () => {
  test("accepts plain decimals and normalizes zeros", () => {
    expect(parseDecimal("0")).toEqual({ negative: false, int: "0", frac: "" });
    expect(parseDecimal("-0")).toEqual({ negative: false, int: "0", frac: "" });
    expect(parseDecimal("007")).toEqual({ negative: false, int: "7", frac: "" });
    expect(parseDecimal("123.4500")).toEqual({
      negative: false,
      int: "123",
      frac: "45",
    });
    expect(parseDecimal("-0.5")).toEqual({
      negative: true,
      int: "0",
      frac: "5",
    });
  });

  test("accepts bigints of any size without precision loss", () => {
    const max = 2n ** 256n - 1n;
    const parsed = parseDecimal(max);
    expect(parsed?.int).toBe(max.toString());
  });

  test("rejects unsafe-integer numbers whose digits no longer mean the value", () => {
    expect(parseDecimal(2 ** 53)).toBeNull();
    expect(parseDecimal(Number.MAX_SAFE_INTEGER)).not.toBeNull();
    expect(parseDecimal(1.5)).toEqual({ negative: false, int: "1", frac: "5" });
  });

  test.each([
    "",
    "abc",
    "1.2.3",
    "0x10",
    "1e3",
    "1e-7",
    "Infinity",
    "NaN",
    ".5",
    "5.",
    "+5",
    "1,000",
    " 5",
  ])("rejects non-decimal input %j", (input) => {
    expect(parseDecimal(input)).toBeNull();
  });

  test("rejects non-finite numbers", () => {
    expect(parseDecimal(Number.NaN)).toBeNull();
    expect(parseDecimal(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("compareDecimals", () => {
  test("orders by sign, magnitude, and fraction", () => {
    expect(compareDecimals("-1", "0")).toBe(-1);
    expect(compareDecimals("2", "10")).toBe(-1);
    expect(compareDecimals("0.5", "0.25")).toBe(1);
    expect(compareDecimals("-0.25", "-0.5")).toBe(1);
    expect(compareDecimals("1.0", "1")).toBe(0);
    expect(compareDecimals(1000n, "1000")).toBe(0);
  });

  test("compares beyond the float-safe range exactly", () => {
    const a = "115792089237316195423570985008687907853269984665640564039457584007913129639935";
    const b = "115792089237316195423570985008687907853269984665640564039457584007913129639934";
    expect(compareDecimals(a, b)).toBe(1);
    expect(compareDecimals(a, a)).toBe(0);
  });

  test("returns null when either side is not numeric", () => {
    expect(compareDecimals("abc", "1")).toBeNull();
    expect(compareDecimals("1", "0x1")).toBeNull();
  });
});

describe("decimalEquals", () => {
  test("matches across representations", () => {
    expect(decimalEquals(1000n, "1000")).toBe(true);
    expect(decimalEquals("1.50", "1.5")).toBe(true);
    expect(decimalEquals("1000", "1001")).toBe(false);
  });
});

describe("addressEquals", () => {
  const lower = "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c";
  const checksummed = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";

  test("matches addresses regardless of checksum casing", () => {
    expect(addressEquals(lower, checksummed)).toBe(true);
    expect(addressEquals(lower, lower)).toBe(true);
  });

  test("rejects different addresses and non-address shapes", () => {
    expect(
      addressEquals(lower, "0x0000000000000000000000000000000000000000")
    ).toBe(false);
    expect(addressEquals("0x1", "0x1")).toBe(false);
    expect(addressEquals(lower, 5n)).toBe(false);
  });

  test("isAddressLike only matches full address shapes", () => {
    expect(isAddressLike(lower)).toBe(true);
    expect(isAddressLike("0x1234")).toBe(false);
    expect(isAddressLike(42)).toBe(false);
  });
});

describe("chainScalarEquals", () => {
  test("compares numerically when either side is a decoded number", () => {
    expect(chainScalarEquals(1000n, "1000")).toBe(true);
    expect(chainScalarEquals("1000", 1000n)).toBe(true);
    expect(chainScalarEquals(1.5, "1.5")).toBe(true);
    expect(chainScalarEquals(1000n, "1001")).toBe(false);
    expect(chainScalarEquals(1000n, "not a number")).toBe(false);
    expect(chainScalarEquals(1000n, true)).toBe(false);
  });

  test("compares addresses case-insensitively and other strings exactly", () => {
    expect(
      chainScalarEquals(
        "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
        "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c"
      )
    ).toBe(true);
    expect(chainScalarEquals("Transfer", "transfer")).toBe(false);
    // Byte strings stay exact — only addresses are checksum-insensitive.
    expect(chainScalarEquals("0xAB12", "0xab12")).toBe(false);
    // Two numeric strings are plain strings; decoded values arrive as bigint.
    expect(chainScalarEquals("1.0", "1")).toBe(false);
  });

  test("compares booleans and null by identity", () => {
    expect(chainScalarEquals(true, true)).toBe(true);
    expect(chainScalarEquals(true, false)).toBe(false);
    expect(chainScalarEquals(null, null)).toBe(true);
    expect(chainScalarEquals(null, "null")).toBe(false);
  });
});

describe("chainValueEquals", () => {
  test("recurses through arrays and tuple objects", () => {
    expect(
      chainValueEquals(
        { to: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", amount: 1000n },
        { amount: "1000", to: "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c" }
      )
    ).toBe(true);
    expect(chainValueEquals([1n, 2n], ["1", "2"])).toBe(true);
    expect(chainValueEquals([1n, 2n], ["2", "1"])).toBe(false);
  });

  test("rejects shape mismatches", () => {
    expect(chainValueEquals([1n], [1n, 2n])).toBe(false);
    expect(chainValueEquals({ a: 1n }, { a: 1n, b: 2n })).toBe(false);
    expect(chainValueEquals({ a: 1n }, [1n])).toBe(false);
    expect(chainValueEquals([1n], { "0": 1n })).toBe(false);
  });
});

describe("normalizeChainValue", () => {
  test("converts bigints to decimal strings at any depth", () => {
    expect(
      normalizeChainValue({
        total: 2n ** 200n,
        entries: [1n, { inner: -5n }],
        flag: true,
        who: "0xAb",
      })
    ).toEqual({
      total: (2n ** 200n).toString(),
      entries: ["1", { inner: "-5" }],
      flag: true,
      who: "0xAb",
    });
  });

  test("keeps JSON primitives and degrades undefined to null", () => {
    expect(normalizeChainValue(undefined)).toBeNull();
    expect(normalizeChainValue(null)).toBeNull();
    expect(normalizeChainValue("x")).toBe("x");
  });
});

describe("subtractDecimals", () => {
  test.each([
    ["5", "3", "2"],
    ["3", "5", "-2"],
    ["-5", "-3", "-2"],
    ["-3", "-5", "2"],
    ["5", "-3", "8"],
    ["-5", "3", "-8"],
    ["1.5", "0.25", "1.25"],
    ["0.1", "0.02", "0.08"],
    ["1000", "1000", "0"],
    ["0", "0.5", "-0.5"],
  ])("%s - %s = %s", (a, b, expected) => {
    const result = subtractDecimals(a, b);
    expect(result && decimalToString(result)).toBe(expected);
  });

  test("subtracts fractional amounts across scale boundaries", () => {
    const result = subtractDecimals("1.005", "0.01");
    expect(result && decimalToString(result)).toBe("0.995");
    const negative = subtractDecimals("0.01", "1.005");
    expect(negative && decimalToString(negative)).toBe("-0.995");
  });

  test("handles uint256-scale operands exactly", () => {
    const max = 2n ** 256n - 1n;
    const result = subtractDecimals(max, 1n);
    expect(result && decimalToString(result)).toBe((max - 1n).toString());
  });

  test("returns null for non-decimals and stringifies parts canonically", () => {
    expect(subtractDecimals("abc", "1")).toBeNull();
    expect(decimalToString({ negative: true, int: "12", frac: "5" })).toBe("-12.5");
    expect(decimalToString({ negative: false, int: "0", frac: "" })).toBe("0");
  });
});

describe("formatChainValue", () => {
  test("renders scalars directly and structures as JSON", () => {
    expect(formatChainValue(1000n)).toBe("1000");
    expect(formatChainValue("0xabc")).toBe("0xabc");
    expect(formatChainValue(true)).toBe("true");
    expect(formatChainValue(null)).toBe("null");
    expect(formatChainValue({ amount: 5n })).toBe('{"amount":"5"}');
  });
});
