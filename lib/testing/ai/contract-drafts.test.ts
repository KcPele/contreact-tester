import { describe, expect, it } from "vitest";
import type { Abi } from "abitype";
import { parseAiContractDraftOutput } from "@/lib/ai/schemas/contract-drafts";
import { contractDraftScope, contractOperationFromAbi } from "./contract-operation";
import { convertAiContractDrafts } from "./contract-draft-adapter";

const abi = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "owner", type: "address" }],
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
  {
    type: "error",
    name: "InsufficientBalance",
    inputs: [{ name: "needed", type: "uint256" }],
  },
] as const satisfies Abi;

function operation() {
  return contractOperationFromAbi({
    contractId: "contract-1",
    contractName: "Token",
    chainId: 56,
    abi: abi as unknown as Abi,
  });
}

describe("ABI evidence", () => {
  it("offers only view and pure functions, and says why the rest were excluded", () => {
    const derived = operation();
    expect(derived.functions.map((entry) => entry.name)).toEqual(["balanceOf"]);
    expect(derived.excluded).toEqual([
      {
        name: "transfer",
        reason: "nonpayable functions are authored by hand, not drafted.",
      },
    ]);
  });

  it("produces canonical signatures and leaf input paths", () => {
    const derived = operation();
    expect(derived.functions[0].signature).toBe("balanceOf(address)");
    expect(derived.functions[0].inputs).toEqual([{ path: "owner", type: "address" }]);
    expect(contractDraftScope(derived).allowedInputPaths["balanceOf(address)"]).toEqual([
      "owner",
    ]);
  });

  it("carries declared custom errors so revert assertions can be exact", () => {
    expect(operation().errors).toEqual([
      { name: "InsufficientBalance", inputs: ["uint256"] },
    ]);
  });

  it("expands tuple components into dotted paths", () => {
    const tupleAbi = [
      {
        type: "function",
        name: "quote",
        stateMutability: "view",
        inputs: [
          {
            name: "order",
            type: "tuple",
            components: [
              { name: "amount", type: "uint256" },
              { name: "token", type: "address" },
            ],
          },
        ],
        outputs: [{ name: "", type: "uint256" }],
      },
    ] as const;
    const derived = contractOperationFromAbi({
      contractId: "c",
      contractName: "Quoter",
      chainId: 1,
      abi: tupleAbi as unknown as Abi,
    });
    expect(derived.functions[0].signature).toBe("quote((uint256,address))");
    expect(contractDraftScope(derived).allowedInputPaths["quote((uint256,address))"]).toEqual([
      "order.amount",
      "order.token",
    ]);
  });
});

describe("output validation against the ABI", () => {
  const scope = contractDraftScope(operation());

  function output(overrides: Record<string, unknown> = {}) {
    return {
      cases: [
        {
          title: "balanceOf returns an integer",
          purpose: "The balance of any address is a uint256.",
          functionSignature: "balanceOf(address)",
          risk: "low",
          safety: "read-only",
          inputs: { owner: "0x0000000000000000000000000000000000000001" },
          assertions: [
            {
              kind: "return-type",
              label: "returns an integer",
              path: null,
              expected: "integer",
            },
          ],
          coverageLabels: ["read"],
          rationale: "Derived from the ABI's declared output type.",
          evidenceReferences: ["function:balanceOf(address)"],
          assumptions: [],
          ...overrides,
        },
      ],
      coverageNotes: [],
      warnings: [],
    };
  }

  it("accepts a case grounded in the supplied ABI", () => {
    expect(parseAiContractDraftOutput(output(), scope)).toMatchObject({ ok: true });
  });

  it("rejects a function the ABI never declared", () => {
    const result = parseAiContractDraftOutput(
      output({ functionSignature: "selfDestruct()" }),
      scope
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain("selfDestruct()");
  });

  it("rejects a state-changing function even though it exists", () => {
    // `transfer` is real but was excluded from the evidence, so it is not in
    // scope — a draft can never propose a transaction.
    const result = parseAiContractDraftOutput(
      output({ functionSignature: "transfer(address,uint256)" }),
      scope
    );
    expect(result.ok).toBe(false);
  });

  it("rejects an argument the function does not take", () => {
    const result = parseAiContractDraftOutput(
      output({ inputs: { spender: "0x01" } }),
      scope
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain("spender");
  });

  it("rejects invented evidence citations", () => {
    const result = parseAiContractDraftOutput(
      output({ evidenceReferences: ["the whitepaper"] }),
      scope
    );
    expect(result.ok).toBe(false);
  });

  it("rejects a case that claims to be state-changing", () => {
    expect(parseAiContractDraftOutput(output({ safety: "state-changing" }), scope).ok).toBe(
      false
    );
  });
});

describe("conversion into real cases", () => {
  const options = {
    contractId: "contract-1",
    maxCases: 10,
    maxAssertionsPerCase: 8,
    promptName: "contract-test-draft-generation",
    promptVersion: "1.0.0",
    generatorName: "adapter",
    generatorVersion: "1.0.0",
    timestamp: "2026-07-31T00:00:00.000Z",
  };

  function proposed(assertions: unknown[]) {
    return {
      cases: [
        {
          title: "balanceOf reads",
          purpose: "reads a balance",
          functionSignature: "balanceOf(address)",
          risk: "low" as const,
          safety: "read-only" as const,
          inputs: { owner: "0x0000000000000000000000000000000000000001" },
          assertions,
          coverageLabels: [],
          rationale: "because",
          evidenceReferences: ["function:balanceOf(address)"],
          assumptions: [],
        },
      ],
      coverageNotes: [],
      warnings: [],
    } as never;
  }

  it("forces read mode, an anonymous caller, and a disabled case", () => {
    const converted = convertAiContractDrafts(
      proposed([{ kind: "return-type", label: "integer", path: null, expected: "integer" }]),
      options
    );
    expect(converted.drafts).toHaveLength(1);
    expect(converted.drafts[0].testCase).toMatchObject({
      mode: "read",
      caller: { kind: "anonymous" },
      enabled: false,
      blockTag: "latest",
      source: "generated",
    });
  });

  it("keeps numeric bounds as decimal strings", () => {
    const converted = convertAiContractDrafts(
      proposed([
        {
          kind: "return-numeric-gte",
          label: "non-negative",
          path: null,
          expected: "0",
        },
      ]),
      options
    );
    expect(converted.drafts[0].testCase.assertions[0]).toMatchObject({
      kind: "return-numeric-gte",
      config: { value: "0" },
    });
  });

  it("drops an assertion whose value cannot be represented, with a warning", () => {
    const converted = convertAiContractDrafts(
      proposed([
        { kind: "return-numeric-gt", label: "bad", path: null, expected: "not a number" },
      ]),
      options
    );
    expect(converted.drafts).toEqual([]);
    expect(converted.warnings.join(" ")).toContain("no assertion survived");
  });

  it("drops an unknown return type rather than guessing one", () => {
    const converted = convertAiContractDrafts(
      proposed([{ kind: "return-type", label: "bad", path: null, expected: "uint256" }]),
      options
    );
    expect(converted.drafts).toEqual([]);
  });
});
