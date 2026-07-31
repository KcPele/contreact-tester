import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { ConsumerContract } from "@/lib/contracts-api/consumer-contract";

/**
 * Reads recorded consumer contracts for the deploy gate.
 *
 * Validated strictly on the way in: a committed file is edited by hand, and a
 * malformed expectation that silently verified nothing would report "safe to
 * deploy" for the worst possible reason.
 */

const MAX_CONSUMERS_BYTES = 2_000_000;

const expectationSchema = z.strictObject({
  id: z.string().min(1).max(200),
  operationKey: z.string().min(1).max(400),
  statuses: z.array(z.number().int().min(100).max(599)).max(50),
  readsPaths: z.array(z.string().max(300)).max(500),
  sendsParameters: z.array(z.string().max(200)).max(200),
  sendsBodyPaths: z.array(z.string().max(300)).max(500),
  observations: z.number().int().nonnegative(),
  lastSeenAt: z.string().optional(),
});

const contractSchema = z.strictObject({
  id: z.string().min(1).max(200),
  consumerName: z.string().trim().min(1).max(200),
  providerBackendId: z.string().min(1).max(200),
  version: z.string().min(1).max(50),
  createdAt: z.string(),
  updatedAt: z.string(),
  expectations: z.array(expectationSchema).max(2_000),
});

const fileSchema = z.union([
  contractSchema,
  z.array(contractSchema).max(200),
  z.strictObject({ contracts: z.array(contractSchema).max(200) }),
]);

export type LoadConsumersResult =
  | { ok: true; contracts: ConsumerContract[] }
  | { ok: false; message: string };

export async function loadConsumerContracts(path: string): Promise<LoadConsumersResult> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch {
    return { ok: false, message: `Cannot read consumer contracts at ${path}` };
  }
  if (text.length > MAX_CONSUMERS_BYTES) {
    return { ok: false, message: "Consumer contracts file exceeds the size limit" };
  }

  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch {
    return { ok: false, message: `${path} is not valid JSON` };
  }

  const parsed = fileSchema.safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      message: `${path} is not a valid consumer contract file: ${parsed.error.issues[0]?.message ?? "unknown error"}`,
    };
  }

  if (Array.isArray(parsed.data)) return { ok: true, contracts: parsed.data };
  if ("contracts" in parsed.data) return { ok: true, contracts: parsed.data.contracts };
  return { ok: true, contracts: [parsed.data] };
}
