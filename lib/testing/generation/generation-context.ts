import { generationCategories } from "./types";
import { stableKey } from "./deterministic";
import { snapshotJsonValue } from "./safe-json";
import type {
  BoundaryGenerationOptions,
  BoundaryGenerationResult,
  GeneratedBoundaryValue,
  GenerationCategory,
  GenerationLimits,
  GenerationProvenance,
} from "./types";

const DEFAULT_LIMITS: GenerationLimits = {
  maxDepth: 6,
  maxNodes: 500,
  maxValues: 200,
  maxTextLength: 256,
  maxSerializedBytes: 65_536,
  maxArrayItems: 8,
  maxObjectProperties: 24,
  maxChoices: 8,
  maxPatternLength: 128,
};

export type GenerationContext = {
  seed: string;
  limits: GenerationLimits;
  categories: Record<GenerationCategory, boolean>;
  values: GeneratedBoundaryValue[];
  skips: BoundaryGenerationResult["skips"];
  visitedNodes: number;
  serializedBytes: number;
  ancestors: WeakSet<object>;
  keys: Set<string>;
  budgetSkips: Set<string>;
};

export function createGenerationContext(
  options: BoundaryGenerationOptions = {}
): GenerationContext {
  const limit = (name: keyof GenerationLimits, minimum: number) => {
    const candidate = options.limits?.[name];
    return typeof candidate === "number" && Number.isFinite(candidate)
      ? Math.max(minimum, Math.floor(candidate))
      : DEFAULT_LIMITS[name];
  };
  const categories = Object.fromEntries(generationCategories.map((category) => [
    category,
    options.categories?.[category] ?? true,
  ])) as Record<GenerationCategory, boolean>;
  return {
    seed: String(options.seed ?? "0"),
    limits: {
      maxDepth: limit("maxDepth", 0),
      maxNodes: limit("maxNodes", 1),
      maxValues: limit("maxValues", 0),
      maxTextLength: limit("maxTextLength", 0),
      maxSerializedBytes: limit("maxSerializedBytes", 0),
      maxArrayItems: limit("maxArrayItems", 0),
      maxObjectProperties: limit("maxObjectProperties", 0),
      maxChoices: limit("maxChoices", 1),
      maxPatternLength: limit("maxPatternLength", 1),
    },
    categories,
    values: [],
    skips: [],
    visitedNodes: 0,
    serializedBytes: 0,
    ancestors: new WeakSet(),
    keys: new Set(),
    budgetSkips: new Set(),
  };
}

function identity(
  provenance: GenerationProvenance,
  category: GenerationCategory | undefined,
  variant: string
): string {
  return [
    provenance.endpointId,
    provenance.source,
    provenance.location ?? "",
    provenance.name ?? "",
    provenance.schemaPath,
    category ?? "skip",
    variant,
  ].join(":");
}

export function addSkip(
  context: GenerationContext,
  provenance: GenerationProvenance,
  reasonCode: string,
  reason: string,
  category?: GenerationCategory,
  variant = reasonCode
): void {
  const key = stableKey(identity(provenance, category, variant));
  if (context.keys.has(key)) return;
  context.keys.add(key);
  context.skips.push({ stableKey: key, category, reasonCode, reason, provenance });
}

export function addValue(
  context: GenerationContext,
  provenance: GenerationProvenance,
  category: GenerationCategory,
  variant: string,
  expectedValidity: "valid" | "invalid",
  value: unknown
): void {
  if (!context.categories[category]) return;
  if (context.values.length >= context.limits.maxValues) {
    if (!context.budgetSkips.has("max-values")) {
      context.budgetSkips.add("max-values");
      addSkip(context, provenance, "max-values", "Generation stopped at the configured value limit.");
    }
    return;
  }
  const snapshot = snapshotJsonValue(value, context.limits);
  if (!snapshot.ok) {
    addSkip(context, provenance, snapshot.reasonCode, snapshot.reason, category, variant);
    return;
  }
  if (context.serializedBytes + snapshot.bytes > context.limits.maxSerializedBytes) {
    if (!context.budgetSkips.has("max-serialized-bytes")) {
      context.budgetSkips.add("max-serialized-bytes");
      addSkip(context, provenance, "max-serialized-bytes", "Generation stopped at the serialized-byte limit.");
    }
    return;
  }
  const key = stableKey(identity(provenance, category, variant));
  if (context.keys.has(key)) return;
  context.keys.add(key);
  context.serializedBytes += snapshot.bytes;
  context.values.push({ stableKey: key, category, variant, expectedValidity, value: snapshot.value, provenance });
}

export function resultFrom(context: GenerationContext): BoundaryGenerationResult {
  return {
    seed: context.seed,
    values: context.values,
    skips: context.skips,
    visitedNodes: context.visitedNodes,
    serializedBytes: context.serializedBytes,
  };
}
