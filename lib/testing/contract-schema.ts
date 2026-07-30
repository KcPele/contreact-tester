import { isAddress } from "viem";
import { z } from "zod";
import type { ContractAssertion } from "./contract-types";
import type { JsonValue } from "./types";

const addressSchema = z
  .string()
  .refine((value): value is `0x${string}` => isAddress(value), {
    message: "Invalid address",
  });

/** Signed decimal: integers and fractions at arbitrary precision. */
const decimalStringSchema = z
  .string()
  .regex(/^-?\d+(\.\d+)?$/, "Must be a decimal number");

/** Unsigned decimal — native-token amounts. */
const amountStringSchema = z
  .string()
  .regex(/^\d+(\.\d+)?$/, "Must be a positive decimal amount");

/** Unsigned integer — gas limits, block numbers. */
const integerStringSchema = z.string().regex(/^\d+$/, "Must be an integer");

const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ])
);

const returnPathSchema = z
  .string()
  .regex(/^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/, "Not a valid output path")
  .optional();

export const contractCallerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("anonymous") }),
  z.object({ kind: z.literal("connected-wallet") }),
  z.object({ kind: z.literal("impersonated"), address: addressSchema }),
]);

export const contractBlockTagSchema = z.union([
  z.literal("latest"),
  z.object({ blockNumber: integerStringSchema }),
]);

const stateDeltaTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("return-value"), signature: z.string().min(1) }),
  z.object({ kind: z.literal("native-balance"), address: addressSchema }),
]);

const assertionBase = {
  id: z.string().min(1),
  label: z.string(),
  enabled: z.boolean(),
};

export const contractAssertionSchema = z.discriminatedUnion("kind", [
  z.object({
    ...assertionBase,
    kind: z.literal("return-equals"),
    config: z.object({ path: returnPathSchema, value: jsonValueSchema }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("return-in"),
    config: z.object({
      path: returnPathSchema,
      values: z.array(jsonValueSchema).min(1),
    }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("return-type"),
    config: z.object({
      path: returnPathSchema,
      valueType: z.enum([
        "integer",
        "address",
        "boolean",
        "string",
        "bytes",
        "array",
        "tuple",
      ]),
    }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("return-numeric-gt"),
    config: z.object({ path: returnPathSchema, value: decimalStringSchema }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("return-numeric-gte"),
    config: z.object({ path: returnPathSchema, value: decimalStringSchema }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("return-numeric-lt"),
    config: z.object({ path: returnPathSchema, value: decimalStringSchema }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("return-numeric-lte"),
    config: z.object({ path: returnPathSchema, value: decimalStringSchema }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("return-numeric-between"),
    config: z.object({
      path: returnPathSchema,
      min: decimalStringSchema,
      max: decimalStringSchema,
      inclusiveMin: z.boolean().optional(),
      inclusiveMax: z.boolean().optional(),
    }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("reverts"),
    config: z.object({}),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("does-not-revert"),
    config: z.object({}),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("revert-error-name"),
    config: z.object({ name: z.string().min(1) }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("revert-error-args"),
    config: z.object({
      name: z.string().min(1),
      args: z.record(z.string(), jsonValueSchema),
    }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("revert-reason-contains"),
    config: z.object({
      text: z.string().min(1),
      caseSensitive: z.boolean().optional(),
    }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("event-emitted"),
    config: z.object({ name: z.string().min(1) }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("event-absent"),
    config: z.object({ name: z.string().min(1) }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("event-count"),
    config: z.object({ name: z.string().min(1), count: z.number().int().min(0) }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("event-arg-equals"),
    config: z.object({
      name: z.string().min(1),
      arg: z.string().min(1),
      value: jsonValueSchema,
      occurrence: z.number().int().min(0).optional(),
    }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("event-sequence"),
    config: z.object({ names: z.array(z.string().min(1)).min(1) }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("state-delta-direction"),
    config: z.object({
      target: stateDeltaTargetSchema,
      direction: z.enum(["increases", "decreases", "unchanged", "changes"]),
    }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("state-delta-equals"),
    config: z.object({
      target: stateDeltaTargetSchema,
      delta: decimalStringSchema,
    }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("gas-under"),
    config: z.object({ max: integerStringSchema }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("receipt-status"),
    config: z.object({ status: z.enum(["success", "reverted"]) }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("receipt-confirmations-min"),
    config: z.object({ min: z.number().int().min(1) }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("receipt-log-count"),
    config: z.object({
      min: z.number().int().min(0).optional(),
      max: z.number().int().min(0).optional(),
    }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("abi-function-exists"),
    config: z.object({ signature: z.string().min(1) }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("abi-function-mutability"),
    config: z.object({
      signature: z.string().min(1),
      expected: z.enum(["view", "pure", "nonpayable", "payable"]),
    }),
  }),
  z.object({
    ...assertionBase,
    kind: z.literal("abi-function-selector"),
    config: z.object({
      signature: z.string().min(1),
      selector: z
        .string()
        .regex(/^0x[0-9a-fA-F]{8}$/, "A selector is 4 bytes, e.g. 0xa9059cbb"),
    }),
  }),
]) as z.ZodType<ContractAssertion>;

export const contractTestCaseSchema = z.object({
  id: z.string().min(1),
  contractId: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).optional(),
  enabled: z.boolean(),
  functionSignature: z
    .string()
    .regex(/^[A-Za-z_$][A-Za-z0-9_$]*\(.*\)$/, "Not a function signature"),
  inputs: z.record(z.string(), z.string()),
  arrayCounts: z.record(z.string(), z.number().int().min(1)),
  mode: z.enum(["read", "simulate", "write"]),
  caller: contractCallerSchema,
  value: amountStringSchema.optional(),
  gasLimit: integerStringSchema.optional(),
  blockTag: contractBlockTagSchema,
  assertions: z.array(contractAssertionSchema),
  source: z.enum(["manual", "generated"]),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const contractInvariantProbeSchema = z.object({
  key: z.string().trim().min(1).max(64),
  functionSignature: z.string().trim().min(1).max(200),
  inputs: z.record(z.string(), z.string()),
  arrayCounts: z.record(z.string(), z.number().int().min(0).max(100)).optional(),
  path: z.string().trim().max(120).optional(),
});

const contractInvariantRuleSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("equals"), left: z.string().min(1), right: z.string().min(1) }),
  z.object({
    kind: z.literal("compare"),
    left: z.string().min(1),
    operator: z.enum(["<", "<=", ">", ">="]),
    right: z.string().min(1),
  }),
  z.object({
    kind: z.literal("sum-equals"),
    addends: z.array(z.string().min(1)).min(1).max(20),
    total: z.string().min(1),
  }),
  z.object({ kind: z.literal("boolean"), probe: z.string().min(1), expected: z.boolean() }),
  z.object({ kind: z.literal("unchanged"), probe: z.string().min(1) }),
  z.object({
    kind: z.literal("monotonic"),
    probe: z.string().min(1),
    direction: z.enum(["non-decreasing", "non-increasing"]),
  }),
]);

export const contractInvariantSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).optional(),
  enabled: z.boolean(),
  probes: z.array(contractInvariantProbeSchema).min(1).max(20),
  rule: contractInvariantRuleSchema,
});

export const contractTestSuiteSchema = z.object({
  id: z.string().min(1),
  contractId: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).optional(),
  testCaseIds: z.array(z.string().min(1)),
  stopOnFailure: z.boolean(),
  invariants: z.array(contractInvariantSchema).max(50).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
