import { describe, expect, test } from "vitest";
import type { AbiParameter } from "viem";
import { buildFields } from "./abi-form";
import { buildCaseInputs } from "./case-draft";

function fieldsFrom(inputs: AbiParameter[]) {
  return buildFields({
    type: "function",
    name: "f",
    stateMutability: "nonpayable",
    inputs,
    outputs: [],
  });
}

describe("buildCaseInputs", () => {
  test("captures scalar leaves trimmed and string leaves raw", () => {
    const descriptors = fieldsFrom([
      { name: "who", type: "address" },
      { name: "memo", type: "string" },
      { name: "amount", type: "uint256" },
    ]);
    const values: Record<string, string> = {
      "0": " 0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c ",
      "1": "  keep my spaces  ",
      "2": " 1000 ",
    };

    const snapshot = buildCaseInputs(
      descriptors,
      (path) => values[path] ?? "",
      () => 1
    );

    expect(snapshot.inputs).toEqual({
      "0": "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      "1": "  keep my spaces  ",
      "2": "1000",
    });
    expect(snapshot.arrayCounts).toEqual({});
  });

  test("records dynamic-array row counts, including nested arrays", () => {
    const descriptors = fieldsFrom([
      { name: "rows", type: "uint256[][]" },
      { name: "fixed", type: "address[2]" },
    ]);
    const counts: Record<string, number> = { "0": 2, "0.0": 1, "0.1": 3 };
    const getCount = (path: string) => counts[path] ?? 1;

    const snapshot = buildCaseInputs(descriptors, () => "5", getCount);

    // The outer dynamic array and each dynamic inner array are recorded;
    // the fixed array is not — its length comes from the ABI.
    expect(snapshot.arrayCounts).toEqual({ "0": 2, "0.0": 1, "0.1": 3 });
    // One leaf per array cell: 1 + 3 inner cells + 2 fixed addresses.
    expect(Object.keys(snapshot.inputs).sort()).toEqual(
      ["0.0.0", "0.1.0", "0.1.1", "0.1.2", "1.0", "1.1"].sort()
    );
  });

  test("captures tuple members by name", () => {
    const descriptors = fieldsFrom([
      {
        name: "order",
        type: "tuple",
        components: [
          { name: "token", type: "address" },
          { name: "quantity", type: "uint128" },
        ],
      },
    ]);

    const snapshot = buildCaseInputs(
      descriptors,
      (path) => ({ "0.token": "0xAb", "0.quantity": "7" })[path] ?? "",
      () => 1
    );

    expect(snapshot.inputs).toEqual({ "0.token": "0xAb", "0.quantity": "7" });
  });
});
