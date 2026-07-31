import { stableHash } from "@/lib/swagger/hash";
import type {
  AiContractDraftOutput,
  AiProposedContractCase,
} from "@/lib/ai/schemas/contract-drafts";
import { contractTestCaseSchema } from "@/lib/testing/contract-schema";
import type {
  ContractAssertion,
  ContractTestCase,
  ContractValueType,
} from "@/lib/testing/contract-types";
import type { AiGeneratedContractDraft } from "./contract-draft-types";

/**
 * Turns proposals into real, disabled contract cases.
 *
 * Three things are decided here rather than by the model, because each one
 * controls whether a call costs money or touches state:
 *
 * - **`mode` is always `read`.** The proposal schema only permits read-only
 *   cases, and this is where that promise is actually kept.
 * - **`caller` is always anonymous.** Running as a connected wallet is a
 *   deliberate choice about identity, not a detail to inherit from a draft.
 * - **`enabled` is always false.** A draft joins the suite only after a human
 *   has read it.
 *
 * Anything that fails the real contract-case validator is dropped with a
 * warning rather than repaired — a repaired guess is still a guess.
 */

const VALUE_TYPES = new Set<ContractValueType>([
  "integer",
  "address",
  "boolean",
  "string",
  "bytes",
  "array",
  "tuple",
]);

export type ContractDraftConversionOptions = {
  contractId: string;
  maxCases: number;
  maxAssertionsPerCase: number;
  promptName: string;
  promptVersion: string;
  generatorName: string;
  generatorVersion: string;
  timestamp: string;
};

export type ContractDraftConversionResult = {
  drafts: AiGeneratedContractDraft[];
  coverageNotes: string[];
  warnings: string[];
};

function assertionFrom(
  proposed: AiProposedContractCase["assertions"][number],
  draftId: string,
  index: number
): ContractAssertion | undefined {
  const id = `assertion-${stableHash(`${draftId}:${index}`)}`;
  const base = { id, label: proposed.label, enabled: true };
  const path = proposed.path && proposed.path.length > 0 ? proposed.path : undefined;

  switch (proposed.kind) {
    case "return-type": {
      const valueType = String(proposed.expected) as ContractValueType;
      if (!VALUE_TYPES.has(valueType)) return undefined;
      return { ...base, kind: "return-type", config: { ...(path ? { path } : {}), valueType } };
    }
    case "return-equals":
      return {
        ...base,
        kind: "return-equals",
        config: { ...(path ? { path } : {}), value: proposed.expected },
      };
    case "return-numeric-gt":
    case "return-numeric-gte":
    case "return-numeric-lt":
    case "return-numeric-lte": {
      // Chain integers exceed Number precision, so bounds travel as decimal
      // strings. A float here would silently lose the low bits of a uint256.
      if (typeof proposed.expected !== "string" && typeof proposed.expected !== "number") {
        return undefined;
      }
      const value = String(proposed.expected);
      if (!/^-?\d+$/.test(value)) return undefined;
      return {
        ...base,
        kind: proposed.kind,
        config: { ...(path ? { path } : {}), value },
      };
    }
    case "reverts":
      return { ...base, kind: "reverts", config: {} };
    case "does-not-revert":
      return { ...base, kind: "does-not-revert", config: {} };
    case "revert-error-name": {
      if (typeof proposed.expected !== "string" || proposed.expected.length === 0) {
        return undefined;
      }
      return { ...base, kind: "revert-error-name", config: { name: proposed.expected } };
    }
    case "revert-reason-contains": {
      if (typeof proposed.expected !== "string" || proposed.expected.length === 0) {
        return undefined;
      }
      return { ...base, kind: "revert-reason-contains", config: { text: proposed.expected } };
    }
    default:
      return undefined;
  }
}

export function convertAiContractDrafts(
  output: AiContractDraftOutput,
  options: ContractDraftConversionOptions
): ContractDraftConversionResult {
  const drafts: AiGeneratedContractDraft[] = [];
  const warnings: string[] = [];

  for (const proposed of output.cases.slice(0, options.maxCases)) {
    const draftId = `contract-draft-${stableHash(
      `${options.contractId}:${proposed.functionSignature}:${proposed.title}`
    )}`;
    const assertions = proposed.assertions
      .slice(0, options.maxAssertionsPerCase)
      .flatMap((assertion, index) => {
        const converted = assertionFrom(assertion, draftId, index);
        if (!converted) {
          warnings.push(
            `Dropped an unusable ${assertion.kind} assertion from “${proposed.title}”.`
          );
          return [];
        }
        return [converted];
      });

    if (assertions.length === 0) {
      warnings.push(`Dropped “${proposed.title}”: no assertion survived validation.`);
      continue;
    }

    const testCase: ContractTestCase = {
      id: `contract-case-${stableHash(draftId)}`,
      contractId: options.contractId,
      name: proposed.title,
      description: proposed.purpose,
      enabled: false,
      functionSignature: proposed.functionSignature,
      inputs: { ...proposed.inputs },
      arrayCounts: {},
      mode: "read",
      caller: { kind: "anonymous" },
      blockTag: "latest",
      assertions,
      source: "generated",
      createdAt: options.timestamp,
      updatedAt: options.timestamp,
    };

    // The same validator the contract editor uses. A draft that would be
    // rejected on save is rejected here instead of surfacing as a broken case.
    const validated = contractTestCaseSchema.safeParse(testCase);
    if (!validated.success) {
      warnings.push(`Dropped “${proposed.title}”: it failed contract case validation.`);
      continue;
    }

    drafts.push({
      draftId,
      testCase: validated.data as ContractTestCase,
      purpose: proposed.purpose,
      risk: proposed.risk,
      safety: "read-only",
      coverageLabels: [...proposed.coverageLabels],
      rationale: proposed.rationale,
      evidenceReferences: [...proposed.evidenceReferences],
      assumptions: [...proposed.assumptions],
      generator: {
        name: options.generatorName,
        version: options.generatorVersion,
        promptName: options.promptName,
        promptVersion: options.promptVersion,
      },
    });
  }

  return { drafts, coverageNotes: [...output.coverageNotes], warnings: [...warnings, ...output.warnings] };
}
