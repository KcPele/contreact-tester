import { describe, expect, test } from "vitest";
import type { PublicClient } from "viem";
import { bsc } from "wagmi/chains";
import type { ContractExecutionResult } from "./contract-execution";
import { runContractTestCases, type ContractRunInput } from "./contract-runner";
import type {
  ContractAssertion,
  ContractInvariant,
  ContractTestCase,
} from "./contract-types";

const ADDRESS = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";

const ABI = [
  {
    type: "function",
    name: "totalSupply",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "who", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

const CONTRACT = {
  id: "contract-1",
  name: "TestToken",
  address: ADDRESS as `0x${string}`,
  chainId: 56,
  abi: ABI as never,
};

let counter = 0;
const dependencies = {
  createId: () => `id-${(counter += 1)}`,
  now: () => new Date(1_700_000_000_000 + counter * 1000),
};

function testCase(overrides: Partial<ContractTestCase> = {}): ContractTestCase {
  return {
    id: `case-${(counter += 1)}`,
    contractId: "contract-1",
    name: "case",
    enabled: true,
    functionSignature: "balanceOf(address)",
    inputs: { "0": ADDRESS },
    arrayCounts: {},
    mode: "read",
    caller: { kind: "anonymous" },
    blockTag: "latest",
    assertions: [],
    source: "manual",
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
    ...overrides,
  };
}

function returnEquals(value: string): ContractAssertion {
  return {
    id: "a-1",
    kind: "return-equals",
    label: "returns expected",
    enabled: true,
    config: { value },
  };
}

function stubClient(reads: Record<string, unknown[]> = {}, balance = 0n) {
  const calls: string[] = [];
  const client = {
    readContract: async ({ functionName }: { functionName: string }) => {
      calls.push(functionName);
      const queue = reads[functionName] ?? [];
      return queue.length > 1 ? queue.shift() : queue[0];
    },
    getBalance: async () => balance,
  } as unknown as PublicClient;
  return { client, calls };
}

function runInput(
  testCases: ContractTestCase[],
  overrides: Partial<ContractRunInput> = {}
): ContractRunInput {
  return {
    contract: CONTRACT,
    chain: bsc,
    testCases,
    allowWrites: false,
    stopOnFailure: false,
    trigger: "manual",
    ...overrides,
  };
}

function okWith(returnValue: unknown): ContractExecutionResult {
  return { ok: true, outcome: { mode: "read", returnValue } };
}

describe("runContractTestCases", () => {
  test("passes a case whose assertions hold and fails one whose do not", async () => {
    const passing = testCase({ assertions: [returnEquals("1000")] });
    const failing = testCase({ assertions: [returnEquals("1001")] });

    const run = await runContractTestCases(
      runInput([passing, failing]),
      dependencies,
      { executeCall: async () => okWith(1000n), createClient: () => stubClient().client }
    );

    expect(run.results.map((r) => r.status)).toEqual(["passed", "failed"]);
    expect(run.passed).toBe(1);
    expect(run.failed).toBe(1);
    expect(run.status).toBe("failed");
    const failedResult = run.results[1];
    expect(failedResult.assertionResults[0].message).toBe(
      "Expected 1001, received 1000"
    );
  });

  test("attaches contract evidence with host-only RPC provenance", async () => {
    const run = await runContractTestCases(
      runInput([testCase({ assertions: [returnEquals("1000")] })]),
      dependencies,
      { executeCall: async () => okWith(1000n), createClient: () => stubClient().client }
    );

    const evidence = run.results[0].contract;
    expect(evidence?.functionSignature).toBe("balanceOf(address)");
    expect(evidence?.mode).toBe("read");
    expect(evidence?.returnValue).toBe("1000");
    expect(evidence?.rpcHost).toBe(new URL(bsc.rpcUrls.default.http[0]).host);
    expect(run.results[0].endpointId).toBe("contract-1");
  });

  test("skips disabled cases and write cases without the opt-in", async () => {
    let executed = 0;
    const cases = [
      testCase({ enabled: false }),
      testCase({ mode: "write", functionSignature: "transfer(address,uint256)", inputs: { "0": ADDRESS, "1": "1" } }),
    ];

    const run = await runContractTestCases(runInput(cases), dependencies, {
      executeCall: async () => {
        executed += 1;
        return okWith(1n);
      },
      createClient: () => stubClient().client,
    });

    expect(executed).toBe(0);
    expect(run.results[0].status).toBe("skipped");
    expect(run.results[0].error).toContain("disabled");
    expect(run.results[1].status).toBe("skipped");
    expect(run.results[1].error).toContain("write opt-in");
  });

  test("provides the transaction sender only when writes are opted in", async () => {
    let senderSeen: unknown;
    const writeCase = testCase({
      mode: "write",
      functionSignature: "transfer(address,uint256)",
      inputs: { "0": ADDRESS, "1": "1" },
      caller: { kind: "connected-wallet" },
    });
    const sender = async () => "0xhash" as `0x${string}`;

    await runContractTestCases(
      runInput([writeCase], { allowWrites: true, sendTransaction: sender, connectedAccount: ADDRESS }),
      dependencies,
      {
        executeCall: async (input) => {
          senderSeen = input.sendTransaction;
          return okWith(true);
        },
        createClient: () => stubClient().client,
      }
    );
    expect(senderSeen).toBe(sender);
  });

  test("errors a case whose function left the ABI", async () => {
    const orphan = testCase({ functionSignature: "renamed(uint256)" });
    const run = await runContractTestCases(runInput([orphan]), dependencies, {
      executeCall: async () => okWith(1n),
      createClient: () => stubClient().client,
    });
    expect(run.results[0].status).toBe("error");
    expect(run.results[0].errorCode).toBe("configuration");
    expect(run.results[0].error).toContain("no longer exists");
  });

  test("maps execution failures to error results and honors stopOnFailure", async () => {
    const first = testCase();
    const second = testCase();
    const run = await runContractTestCases(
      runInput([first, second], { stopOnFailure: true }),
      dependencies,
      {
        executeCall: async () => ({ ok: false, code: "transport", error: "RPC unreachable" }),
        createClient: () => stubClient().client,
      }
    );
    expect(run.results[0].status).toBe("error");
    expect(run.results[0].errorCode).toBe("transport");
    expect(run.results[1].status).toBe("skipped");
    expect(run.results[1].error).toContain("earlier failure");
  });

  test("cancels the run when the wallet rejects a transaction", async () => {
    const run = await runContractTestCases(
      runInput([testCase(), testCase()], { allowWrites: true }),
      dependencies,
      {
        executeCall: async () => ({ ok: false, code: "canceled", error: "Transaction was rejected in the wallet" }),
        createClient: () => stubClient().client,
      }
    );
    expect(run.results[0].status).toBe("error");
    expect(run.results[1].status).toBe("skipped");
    expect(run.results[1].error).toContain("canceled");
    expect(run.status).toBe("canceled");
  });

  test("observes state-delta targets before and after the call", async () => {
    const { client, calls } = stubClient({ totalSupply: [1000n, 1500n] });
    const deltaCase = testCase({
      functionSignature: "transfer(address,uint256)",
      mode: "simulate",
      inputs: { "0": ADDRESS, "1": "1" },
      assertions: [
        {
          id: "a-1",
          kind: "state-delta-direction",
          label: "supply increases",
          enabled: true,
          config: {
            target: { kind: "return-value", signature: "totalSupply()" },
            direction: "increases",
          },
        },
      ],
    });

    const run = await runContractTestCases(runInput([deltaCase]), dependencies, {
      executeCall: async () => ({ ok: true, outcome: { mode: "simulate", returnValue: true } }),
      createClient: () => client,
    });

    expect(calls).toEqual(["totalSupply", "totalSupply"]);
    expect(run.results[0].status).toBe("passed");
    expect(run.results[0].assertionResults[0].message).toContain("1000");
    expect(run.results[0].assertionResults[0].message).toContain("1500");
  });

  test("skips observation for unobservable targets so assertions fail honestly", async () => {
    const deltaCase = testCase({
      assertions: [
        {
          id: "a-1",
          kind: "state-delta-direction",
          label: "mystery moves",
          enabled: true,
          config: {
            target: { kind: "return-value", signature: "notInAbi()" },
            direction: "increases",
          },
        },
      ],
    });

    const run = await runContractTestCases(runInput([deltaCase]), dependencies, {
      executeCall: async () => okWith(1n),
      createClient: () => stubClient().client,
    });

    expect(run.results[0].status).toBe("failed");
    expect(run.results[0].assertionResults[0].message).toContain("No state observation");
  });

  test("a case with zero assertions passes as a snapshot step", async () => {
    const run = await runContractTestCases(runInput([testCase()]), dependencies, {
      executeCall: async () => okWith(42n),
      createClient: () => stubClient().client,
    });
    expect(run.results[0].status).toBe("passed");
  });
});

describe("runContractTestCases — invariants", () => {
  function supplyInvariant(
    rule: ContractInvariant["rule"],
    probes: ContractInvariant["probes"] = [
      { key: "total", functionSignature: "totalSupply()", inputs: {} },
    ]
  ): ContractInvariant {
    return { id: "inv-1", name: "supply holds", enabled: true, probes, rule };
  }

  /**
   * The Phase 2 exit criterion: an invariant break must be attributed to the
   * step that caused it, inside the same report as ordinary assertions.
   */
  test("flags the step where the invariant breaks, not the whole run", async () => {
    const steps = [testCase({ name: "step one" }), testCase({ name: "step two" })];
    const supplies = [1_000n, 1_000n, 900n];
    let index = 0;

    const run = await runContractTestCases(
      runInput(steps, {
        invariants: [supplyInvariant({ kind: "monotonic", probe: "total", direction: "non-decreasing" })],
      }),
      dependencies,
      {
        createClient: () => stubClient().client,
        executeCall: async ({ testCase: current }) =>
          current.functionSignature === "totalSupply()"
            ? okWith(supplies[Math.min(index++, supplies.length - 1)])
            : okWith(0n),
      }
    );

    const [first, second] = run.results;
    expect(first.assertionResults.every((entry) => entry.passed)).toBe(true);
    expect(first.status).toBe("passed");

    const broken = second.assertionResults.find((entry) => entry.kind === "contract-invariant");
    expect(broken?.passed).toBe(false);
    expect(second.status).toBe("failed");
    expect(run.failed).toBe(1);
  });

  test("a held invariant appears on every step without failing it", async () => {
    const steps = [testCase({ name: "one" }), testCase({ name: "two" })];

    const run = await runContractTestCases(
      runInput(steps, {
        invariants: [supplyInvariant({ kind: "compare", left: "total", operator: "<=", right: "=5000" })],
      }),
      dependencies,
      {
        createClient: () => stubClient().client,
        executeCall: async ({ testCase: current }) =>
          okWith(current.functionSignature === "totalSupply()" ? 1_000n : 0n),
      }
    );

    for (const result of run.results) {
      const invariant = result.assertionResults.find((entry) => entry.kind === "contract-invariant");
      expect(invariant?.passed).toBe(true);
    }
    expect(run.passed).toBe(2);
  });

  test("refuses a probe that would change state", async () => {
    const run = await runContractTestCases(
      runInput([testCase()], {
        invariants: [
          supplyInvariant({ kind: "boolean", probe: "bad", expected: true }, [
            { key: "bad", functionSignature: "transfer(address,uint256)", inputs: {} },
          ]),
        ],
      }),
      dependencies,
      { createClient: () => stubClient().client, executeCall: async () => okWith(0n) }
    );

    const invariant = run.results[0].assertionResults.find(
      (entry) => entry.kind === "contract-invariant"
    );
    expect(invariant?.passed).toBe(false);
    expect(invariant?.message).toContain("must not change state");
  });

  test("reports a probe whose function left the ABI", async () => {
    const run = await runContractTestCases(
      runInput([testCase()], {
        invariants: [
          supplyInvariant({ kind: "boolean", probe: "gone", expected: true }, [
            { key: "gone", functionSignature: "paused()", inputs: {} },
          ]),
        ],
      }),
      dependencies,
      { createClient: () => stubClient().client, executeCall: async () => okWith(0n) }
    );

    const invariant = run.results[0].assertionResults.find(
      (entry) => entry.kind === "contract-invariant"
    );
    expect(invariant?.passed).toBe(false);
    expect(invariant?.message).toContain("not in the contract's ABI");
  });

  test("a run without invariants is unchanged", async () => {
    const run = await runContractTestCases(
      runInput([testCase({ assertions: [returnEquals("5")] })]),
      dependencies,
      { createClient: () => stubClient().client, executeCall: async () => okWith(5n) }
    );

    expect(run.results[0].assertionResults).toHaveLength(1);
    expect(run.passed).toBe(1);
  });
});
