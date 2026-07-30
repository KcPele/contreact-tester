import { describe, expect, it } from "vitest";
import type { ContractTestCase } from "@/lib/testing/contract-types";
import type { TestingProjectContent } from "@/lib/testing/project-manifest";
import { planContractRuns } from "./run-contracts";

const ADDRESS = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";

function contractCase(
  id: string,
  overrides: Partial<ContractTestCase> = {}
): ContractTestCase {
  return {
    id,
    contractId: "c-1",
    name: id,
    enabled: true,
    functionSignature: "totalSupply()",
    inputs: {},
    arrayCounts: {},
    mode: "read",
    caller: { kind: "anonymous" },
    blockTag: "latest",
    assertions: [],
    source: "manual",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function content(overrides: Partial<TestingProjectContent> = {}): TestingProjectContent {
  return {
    backend: { id: "b-1", name: "Core", baseUrlReference: "core" },
    endpoints: [],
    testCases: [],
    suites: [],
    workflows: [],
    environments: [],
    dataTables: [],
    contracts: [
      { id: "c-1", name: "Token", address: ADDRESS, chainId: 56, abi: [], rpcReference: "bsc" },
    ],
    contractTestCases: [contractCase("case-1")],
    contractSuites: [],
    ...overrides,
  } as TestingProjectContent;
}

describe("planContractRuns", () => {
  it("plans a run per contract with its enabled cases", () => {
    const { plans, errors } = planContractRuns(content(), { CT_RPC_URL_BSC: "https://rpc.test" });

    expect(errors).toEqual([]);
    expect(plans).toHaveLength(1);
    expect(plans[0].cases.map((entry) => entry.id)).toEqual(["case-1"]);
    expect(plans[0].rpcUrl).toBe("https://rpc.test");
  });

  it("derives the RPC variable from the contract's opaque reference", () => {
    const { plans } = planContractRuns(content(), {});

    expect(plans[0].rpcVariable).toBe("CT_RPC_URL_BSC");
    expect(plans[0].rpcUrl).toBeUndefined();
  });

  it("excludes disabled cases", () => {
    const { plans } = planContractRuns(
      content({ contractTestCases: [contractCase("off", { enabled: false })] }),
      {}
    );

    expect(plans).toHaveLength(0);
  });

  it("reports an unsupported chain instead of dropping the contract", () => {
    const { plans, errors } = planContractRuns(
      content({
        contracts: [
          { id: "c-1", name: "Token", address: ADDRESS, chainId: 999, abi: [], rpcReference: "x" },
        ],
      }),
      {}
    );

    expect(plans).toHaveLength(0);
    expect(errors[0]).toContain("999");
  });

  it("restricts to a named contract suite and honours its order", () => {
    const project = content({
      contractTestCases: [contractCase("a"), contractCase("b"), contractCase("c")],
      contractSuites: [{
        id: "suite-1",
        contractId: "c-1",
        name: "Smoke",
        testCaseIds: ["c", "a"],
        stopOnFailure: false,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      }],
    });

    const { plans } = planContractRuns(project, {}, { suiteId: "suite-1" });

    expect(plans[0].cases.map((entry) => entry.id)).toEqual(["c", "a"]);
  });

  it("plans nothing when the named suite is not a contract suite", () => {
    const { plans } = planContractRuns(content(), {}, { suiteId: "an-http-suite" });

    expect(plans).toEqual([]);
  });

  it("is inert for a project with no contracts", () => {
    const { plans, errors } = planContractRuns(
      content({ contracts: undefined, contractTestCases: undefined }),
      {}
    );

    expect(plans).toEqual([]);
    expect(errors).toEqual([]);
  });
});
