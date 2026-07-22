import type {
  AiPrivacyPreferences,
  AiProviderPreferences,
} from "../types";

export type OpenRouterProviderPreferences = {
  allow_fallbacks: boolean;
  only?: string[];
  ignore?: string[];
  order?: string[];
  require_parameters: true;
  data_collection: "deny";
  zdr?: true;
  max_price?: {
    prompt?: number;
    completion?: number;
  };
};

export function toOpenRouterProviderPreferences(
  provider: AiProviderPreferences,
  privacy: AiPrivacyPreferences
): OpenRouterProviderPreferences {
  const maxPrice = {
    prompt: provider.maxPromptUsdPerMillionTokens,
    completion: provider.maxCompletionUsdPerMillionTokens,
  };
  const hasMaxPrice = maxPrice.prompt !== undefined || maxPrice.completion !== undefined;

  return {
    allow_fallbacks: provider.allowFallbacks,
    only: provider.allowedProviders,
    ignore: provider.deniedProviders,
    order: provider.order,
    // Strict JSON Schema must never be silently ignored by a routed provider.
    require_parameters: true,
    data_collection: privacy.dataCollection,
    zdr: privacy.zeroDataRetention ? true : undefined,
    max_price: hasMaxPrice ? maxPrice : undefined,
  };
}
