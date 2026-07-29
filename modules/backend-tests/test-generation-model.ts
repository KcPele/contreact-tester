import {
  comprehensiveCaseCategories,
  type ComprehensiveCaseCategory,
  type ComprehensiveGenerationOptions,
} from "@/lib/testing/comprehensive-cases";
import {
  generationCategories,
  type GenerationCategory,
} from "@/lib/testing/generation/types";

export type TestGenerationForm = {
  seed: string;
  maxCases: number | undefined;
  responseTimeLimitMs: number | undefined;
  payloadSizeLimitBytes: number | undefined;
  negativeStatuses: string;
  enableMutationCases: boolean;
  caseCategories: Record<ComprehensiveCaseCategory, boolean>;
  valueCategories: Record<GenerationCategory, boolean>;
};

function enabledRecord<Key extends string>(keys: readonly Key[]): Record<Key, boolean> {
  return Object.fromEntries(keys.map((key) => [key, true])) as Record<Key, boolean>;
}

export const defaultGenerationForm: TestGenerationForm = {
  seed: "contract-tester",
  maxCases: 120,
  responseTimeLimitMs: 2_000,
  payloadSizeLimitBytes: 1_048_576,
  negativeStatuses: "400, 404, 409, 415, 422",
  enableMutationCases: false,
  caseCategories: enabledRecord(comprehensiveCaseCategories),
  valueCategories: enabledRecord(generationCategories),
};

export function parseNegativeStatuses(value: string): number[] {
  return [...new Set(value.split(",").flatMap((token) => {
    const parsed = Number(token.trim());
    return Number.isInteger(parsed) && parsed >= 400 && parsed <= 499 ? [parsed] : [];
  }))].sort((left, right) => left - right);
}

export function buildComprehensiveGenerationOptions(
  form: TestGenerationForm,
  hasAuthentication: boolean
): ComprehensiveGenerationOptions {
  const seed = form.seed.trim();
  const negativeStatusCodes = parseNegativeStatuses(form.negativeStatuses);
  return {
    seed: seed || undefined,
    maxCases: form.maxCases,
    hasAuthentication,
    responseTimeLimitMs: form.responseTimeLimitMs,
    payloadSizeLimitBytes: form.payloadSizeLimitBytes,
    negativeStatusCodes: negativeStatusCodes.length > 0 ? negativeStatusCodes : undefined,
    enableMutationCases: form.enableMutationCases,
    categories: { ...form.caseCategories },
    valueCategories: { ...form.valueCategories },
  };
}
