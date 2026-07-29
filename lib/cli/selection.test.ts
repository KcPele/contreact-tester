import { describe, expect, it } from "vitest";
import type { ApiTestCase } from "@/lib/testing/types";
import type { TestingProjectContent } from "@/lib/testing/project-manifest";
import { applyShard, parseShard, selectAffected } from "./selection";

function testCase(id: string, endpointId: string): ApiTestCase {
  return { id, endpointId, name: id, enabled: true } as ApiTestCase;
}

const content = {
  backend: { id: "b", name: "B", baseUrlReference: "b" },
  endpoints: [
    { id: "e-users", backendId: "b", name: "Users", method: "GET", path: "/users", parameters: [], responses: [] },
    { id: "e-orders", backendId: "b", name: "Orders", method: "GET", path: "/orders", parameters: [], responses: [] },
  ],
  testCases: [
    testCase("t-1", "e-users"),
    testCase("t-2", "e-users"),
    testCase("t-3", "e-orders"),
  ],
  suites: [],
  workflows: [],
  environments: [],
  dataTables: [],
} as unknown as TestingProjectContent;

describe("parseShard", () => {
  it("accepts a valid 1-based shard", () => {
    expect(parseShard("2/3")).toEqual({ index: 2, total: 3 });
    expect(parseShard(" 1/1 ")).toEqual({ index: 1, total: 1 });
  });

  it("rejects malformed or out-of-range shards", () => {
    for (const value of ["", "1", "0/3", "4/3", "-1/3", "a/b", "1/0"]) {
      expect(parseShard(value)).toBeUndefined();
    }
  });
});

describe("applyShard", () => {
  const cases = ["a", "b", "c", "d", "e"].map((id) => testCase(id, "e-users"));

  it("partitions without overlap and without loss", () => {
    const shards = [1, 2, 3].map((index) => applyShard(cases, { index, total: 3 }));
    const combined = shards.flat().map((entry) => entry.id).sort();

    expect(combined).toEqual(["a", "b", "c", "d", "e"]);
    expect(new Set(combined).size).toBe(5);
  });

  it("preserves relative order inside a shard", () => {
    expect(applyShard(cases, { index: 1, total: 2 }).map((entry) => entry.id))
      .toEqual(["a", "c", "e"]);
  });

  it("returns everything for a single shard", () => {
    expect(applyShard(cases, { index: 1, total: 1 })).toHaveLength(5);
  });
});

describe("selectAffected", () => {
  const cases = content.testCases;

  it("selects every case targeting a changed endpoint", () => {
    const result = selectAffected(content, cases, ["testing/endpoints/e-users.json"]);

    expect(result.narrowed).toBe(true);
    expect(result.cases.map((entry) => entry.id)).toEqual(["t-1", "t-2"]);
  });

  it("selects a directly changed test case", () => {
    const result = selectAffected(content, cases, ["testing/tests/t-3.json"]);

    expect(result.cases.map((entry) => entry.id)).toEqual(["t-3"]);
  });

  it("combines endpoint and test changes without duplicating", () => {
    const result = selectAffected(content, cases, [
      "testing/endpoints/e-orders.json",
      "testing/tests/t-1.json",
    ]);

    expect(result.cases.map((entry) => entry.id)).toEqual(["t-1", "t-3"]);
  });

  it("fails open when a change cannot be mapped", () => {
    const result = selectAffected(content, cases, ["testing/project.json"]);

    expect(result.narrowed).toBe(false);
    expect(result.cases).toHaveLength(3);
  });

  it("fails open when nothing recognisable changed", () => {
    const result = selectAffected(content, cases, ["README.md"]);

    expect(result.narrowed).toBe(false);
    expect(result.cases).toHaveLength(3);
  });

  it("preserves order after narrowing", () => {
    const result = selectAffected(content, cases, [
      "testing/tests/t-3.json",
      "testing/tests/t-1.json",
    ]);

    expect(result.cases.map((entry) => entry.id)).toEqual(["t-1", "t-3"]);
  });
});
