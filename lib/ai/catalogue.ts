import type { NormalizedAiModel } from "./types";

export type SafeAiModelCatalogueEntry = NormalizedAiModel;

/** Explicit field allowlist for the browser-facing model catalogue route. */
export function serializeSafeModelCatalogue(
  models: readonly NormalizedAiModel[]
): SafeAiModelCatalogueEntry[] {
  return models.map((model) => ({
    id: model.id,
    authorId: model.authorId,
    name: model.name,
    description: model.description,
    createdAt: model.createdAt,
    deprecatedAt: model.deprecatedAt,
    deprecated: model.deprecated,
    contextLength: model.contextLength,
    maxOutputTokens: model.maxOutputTokens,
    inputModalities: [...model.inputModalities],
    outputModalities: [...model.outputModalities],
    supportedParameters: [...model.supportedParameters],
    capabilities: { ...model.capabilities },
    pricing: { ...model.pricing },
  }));
}
