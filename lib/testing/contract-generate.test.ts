import { describe, expect, test } from "vitest";
import type { Abi } from "viem";
import {
  generateContractCases,
  MAX_ARRAY_PROBE_LENGTH,
  MAX_GENERATED_CASES,
  NON_OWNER_PROBE_ADDRESS,
  PAYABLE_PROBE_VALUE,
} from "./contract-generate";

const TOKEN_ABI = [
  {
    type: "function",
    name: "name",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
  {
    type: "function",
    name: "getInfo",
    stateMutability: "view",
    inputs: [],
    outputs: [
      { name: "symbol", type: "string" },
      { name: "supply", type: "uint256" },
    ],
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
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "previewMint",
    stateMutability: "pure",
    inputs: [
      { name: "amount", type: "uint8" },
      { name: "memo", type: "bytes" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "sumOf",
    stateMutability: "view",
    inputs: [{ name: "values", type: "uint256[]" }],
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
    type: "function",
    name: "deposit",
    stateMutability: "payable",
    inputs: [],
    outputs: [],
  },
  {
    type: "function",
    name: "owner",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
  },
  { type: "event", name: "Transfer", inputs: [] },
] as unknown as Abi;

const generated = generateContractCases("contract-1", TOKEN_ABI);

function casesNamed(fragment: string) {
  return generated.cases.filter((testCase) => testCase.name.includes(fragment));
}

describe("generateContractCases — view snapshots", () => {
  test("creates a read case per zero-input view with output type assertions", () => {
    const name = casesNamed("name()")[0];
    expect(name.mode).toBe("read");
    expect(name.caller).toEqual({ kind: "anonymous" });
    expect(name.assertions.map((a) => a.kind)).toEqual(["return-type"]);
    expect(name.assertions[0].config).toEqual({ valueType: "string" });
  });

  test("multi-output functions get one assertion per output with paths", () => {
    const info = casesNamed("getInfo()")[0];
    expect(info.assertions.map((a) => a.config)).toEqual([
      { path: "symbol", valueType: "string" },
      { path: "supply", valueType: "integer" },
    ]);
  });

  test("view snapshots do not cover functions with inputs", () => {
    expect(
      generated.cases.filter(
        (c) => c.functionSignature === "balanceOf(address)" && c.name.includes("reads successfully")
      )
    ).toHaveLength(0);
  });
});

describe("generateContractCases — boundaries", () => {
  test("zero-address case targets the first address leaf, others default", () => {
    const zero = casesNamed("zero address").find((c) => c.functionSignature === "allowance(address,address)");
    if (!zero) throw new Error("expected an allowance zero-address case");
    expect(zero.inputs["0"]).toBe("0x0000000000000000000000000000000000000000");
    expect(zero.inputs["1"]).toBe(NON_OWNER_PROBE_ADDRESS);
    expect(zero.assertions[0].kind).toBe("return-type");
  });

  test("uint-max respects the declared bit width", () => {
    const max = casesNamed("maximum uint8")[0];
    expect(max.inputs["0"]).toBe("255");
    // Dynamic bytes default to non-empty so the empty boundary is distinct.
    expect(max.inputs["1"]).toBe("0x1234");
  });

  test("empty case zeroes dynamic arrays and array-length probes add rows", () => {
    const empty = casesNamed("empty inputs").find(
      (c) => c.functionSignature === "sumOf(uint256[])"
    );
    expect(empty).toBeDefined();
    expect(empty!.arrayCounts["0"]).toBe(0);
    expect(empty!.inputs["0.0"]).toBeUndefined();

    const long = casesNamed(`${MAX_ARRAY_PROBE_LENGTH}-row array`)[0];
    expect(long.arrayCounts["0"]).toBe(MAX_ARRAY_PROBE_LENGTH);
    expect(long.inputs["0.0"]).toBe("1");
    expect(long.inputs["0.2"]).toBe("1");
  });
});

describe("generateContractCases — probes", () => {
  test("every state-changing function gets an access-control probe", () => {
    const probes = generated.cases.filter((c) => c.name.includes("reverts for a non-owner"));
    expect(probes.map((c) => c.functionSignature).sort()).toEqual([
      "deposit()",
      "transfer(address,uint256)",
    ]);
    const transfer = probes.find((c) => c.functionSignature === "transfer(address,uint256)");
    if (!transfer) throw new Error("expected a transfer access-control probe");
    expect(transfer.mode).toBe("simulate");
    expect(transfer.caller).toEqual({ kind: "impersonated", address: NON_OWNER_PROBE_ADDRESS });
    expect(transfer.assertions.map((a) => a.kind)).toEqual(["reverts"]);
    expect(transfer.enabled).toBe(true);
  });

  test("payable probes arrive disabled with a review name", () => {
    const payable = generated.cases.filter((c) => c.name.includes("accepts value (review)"));
    expect(payable).toHaveLength(1);
    expect(payable[0].enabled).toBe(false);
    expect(payable[0].value).toBe(PAYABLE_PROBE_VALUE);
    expect(payable[0].assertions[0].kind).toBe("does-not-revert");
  });
});

describe("generateContractCases — ABI surface pins", () => {
  test("pins every function's existence and write mutability on one anchor case", () => {
    const surface = generated.cases.find((c) => c.name === "ABI surface pins");
    expect(surface).toBeDefined();
    expect(surface!.mode).toBe("read");
    const exists = surface!.assertions.filter((a) => a.kind === "abi-function-exists");
    expect(exists).toHaveLength(9);
    const mutability = surface!.assertions.filter((a) => a.kind === "abi-function-mutability");
    expect(mutability.map((a) => a.config)).toEqual([
      { signature: "transfer(address,uint256)", expected: "nonpayable" },
      { signature: "deposit()", expected: "payable" },
    ]);
  });

  test("skips the surface case when no zero-input view anchors it", () => {
    const writesOnly = generateContractCases("contract-1", [
      {
        type: "function",
        name: "ping",
        stateMutability: "nonpayable",
        inputs: [],
        outputs: [],
      },
    ] as unknown as Abi);
    expect(writesOnly.cases.find((c) => c.name === "ABI surface pins")).toBeUndefined();
    expect(writesOnly.skipped.some((s) => s.kind === "abi-surface")).toBe(true);
  });
});

describe("generateContractCases — determinism and findings", () => {
  test("regeneration produces identical ids — idempotent upserts", () => {
    const again = generateContractCases("contract-1", TOKEN_ABI);
    expect(again.cases.map((c) => c.id)).toEqual(generated.cases.map((c) => c.id));
    expect(new Set(generated.cases.map((c) => c.id)).size).toBe(generated.cases.length);
  });

  test("ids are scoped per contract", () => {
    const other = generateContractCases("contract-2", TOKEN_ABI);
    const mine = new Set(generated.cases.map((c) => c.id));
    expect(other.cases.every((c) => !mine.has(c.id))).toBe(true);
  });

  test("no findings when events and an access surface exist", () => {
    expect(generated.findings).toHaveLength(0);
  });

  test("warns when writes exist without events, notes missing access surface and proxies", () => {
    const bare = generateContractCases("contract-1", [
      {
        type: "function",
        name: "rug",
        stateMutability: "nonpayable",
        inputs: [],
        outputs: [],
      },
      {
        type: "function",
        name: "implementation",
        stateMutability: "view",
        inputs: [],
        outputs: [{ name: "", type: "address" }],
      },
    ] as unknown as Abi);
    expect(bare.findings.some((f) => f.severity === "warning" && f.message.includes("no events"))).toBe(true);
    expect(bare.findings.some((f) => f.message.includes("access-control surface"))).toBe(true);
    expect(bare.findings.some((f) => f.message.includes("Proxy pattern"))).toBe(true);
  });

  test("caps generation and reports the cap as a skip", () => {
    const huge = Array.from({ length: 300 }, (_, index) => ({
      type: "function",
      name: `write${index}`,
      stateMutability: "nonpayable",
      inputs: [],
      outputs: [],
    })) as unknown as Abi;
    const result = generateContractCases("contract-1", huge);
    expect(result.cases.length).toBeLessThanOrEqual(MAX_GENERATED_CASES);
    expect(result.skipped.some((s) => s.reason.includes("capped"))).toBe(true);
  });
});
