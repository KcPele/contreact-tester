import { z } from "zod";

/**
 * Contract test drafts.
 *
 * Deliberately narrower than the HTTP draft schema. A model may propose what to
 * call and what to assert about the result, but never how much value to send,
 * which account to send from, or which block to read at — those decide whether
 * a call costs money or touches production state, and they stay with the human.
 *
 * Assertion kinds are restricted to the read-only and revert families for the
 * same reason: a proposed event or receipt assertion implies a transaction, and
 * a draft must not imply one.
 */

const boundedText = (max: number) => z.string().trim().min(1).max(max);

const returnValueSchema = z.union([
  z.string().max(500),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);

export const aiProposedContractAssertionSchema = z.strictObject({
  kind: z.enum([
    "return-type",
    "return-equals",
    "return-numeric-gt",
    "return-numeric-gte",
    "return-numeric-lt",
    "return-numeric-lte",
    "reverts",
    "does-not-revert",
    "revert-error-name",
    "revert-reason-contains",
  ]),
  label: boundedText(160),
  /** Dotted path into a struct or tuple return, null for the whole value. */
  path: z.string().trim().max(256).nullable(),
  expected: returnValueSchema,
});

export const aiProposedContractCaseSchema = z.strictObject({
  title: boundedText(120),
  purpose: boundedText(500),
  /** Must be one of the signatures supplied in the ABI evidence. */
  functionSignature: boundedText(300),
  risk: z.enum(["low", "medium", "high"]),
  /**
   * A draft may only be read-only. Anything that changes chain state is a
   * human decision about gas, ordering, and irreversibility.
   */
  safety: z.literal("read-only"),
  /** Leaf path → literal argument, as the ABI form would receive it. */
  inputs: z.record(z.string().max(200), z.string().max(500)),
  assertions: z.array(aiProposedContractAssertionSchema).min(1).max(8),
  coverageLabels: z.array(boundedText(50)).max(12),
  rationale: boundedText(1_000),
  evidenceReferences: z.array(boundedText(300)).min(1).max(20),
  assumptions: z.array(boundedText(300)).max(10),
});

export const aiContractDraftOutputSchema = z.strictObject({
  cases: z.array(aiProposedContractCaseSchema).max(12),
  coverageNotes: z.array(boundedText(500)).max(20),
  warnings: z.array(boundedText(500)).max(20),
});

export type AiProposedContractCase = z.infer<typeof aiProposedContractCaseSchema>;
export type AiContractDraftOutput = z.infer<typeof aiContractDraftOutputSchema>;

export const AI_CONTRACT_DRAFT_OUTPUT_JSON_SCHEMA = z.toJSONSchema(
  aiContractDraftOutputSchema,
  { target: "draft-2020-12" }
) as Record<string, unknown>;

export type ContractDraftScope = {
  allowedSignatures: readonly string[];
  allowedInputPaths: Readonly<Record<string, readonly string[]>>;
  allowedEvidenceReferences: readonly string[];
};

export type ContractDraftParseResult =
  | { ok: true; output: AiContractDraftOutput }
  | { ok: false; reason: string };

/**
 * Validates the model's output against the evidence it was given.
 *
 * Schema validity is not enough: a well-formed case naming a function that does
 * not exist, or an argument the ABI never declared, would be a confident
 * fabrication. Anything outside the supplied scope is rejected rather than
 * repaired, because repairing it would guess at intent.
 */
export function parseAiContractDraftOutput(
  value: unknown,
  scope: ContractDraftScope
): ContractDraftParseResult {
  const parsed = aiContractDraftOutputSchema.safeParse(value);
  if (!parsed.success) {
    return { ok: false, reason: "Contract draft output does not match the required schema." };
  }
  const signatures = new Set(scope.allowedSignatures);
  const references = new Set(scope.allowedEvidenceReferences);

  for (const proposed of parsed.data.cases) {
    if (!signatures.has(proposed.functionSignature)) {
      return {
        ok: false,
        reason: `Draft targets "${proposed.functionSignature}", which is not in the supplied ABI.`,
      };
    }
    const allowedPaths = new Set(scope.allowedInputPaths[proposed.functionSignature] ?? []);
    for (const path of Object.keys(proposed.inputs)) {
      if (!allowedPaths.has(path)) {
        return {
          ok: false,
          reason: `Draft sets "${path}", which is not an argument of ${proposed.functionSignature}.`,
        };
      }
    }
    for (const reference of proposed.evidenceReferences) {
      if (!references.has(reference)) {
        return { ok: false, reason: "Draft cites evidence that was not supplied." };
      }
    }
  }
  return { ok: true, output: parsed.data };
}
