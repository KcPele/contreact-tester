import { Abi as AbiSchema } from "abitype/zod";
import type { Abi } from "viem";

export type AbiValidation =
  | { ok: true; abi: Abi; functionCount: number }
  | { ok: false; error: string };

export function validateAbi(raw: string): AbiValidation {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Not valid JSON — paste the full ABI array." };
  }

  if (!Array.isArray(parsed)) {
    return { ok: false, error: "ABI must be a JSON array of entries." };
  }

  const result = AbiSchema.safeParse(parsed);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue?.path?.length ? ` (entry ${String(issue.path[0])})` : "";
    return {
      ok: false,
      error: `Invalid ABI${where}: ${issue?.message ?? "unrecognized shape"}.`,
    };
  }

  const abi = result.data as Abi;
  const functionCount = abi.filter((item) => item.type === "function").length;
  if (functionCount === 0) {
    return { ok: false, error: "ABI contains no callable functions." };
  }

  return { ok: true, abi, functionCount };
}
