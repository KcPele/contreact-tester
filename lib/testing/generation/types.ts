export const generationCategories = [
  "representative",
  "enum-const",
  "string-edge",
  "format",
  "numeric-boundary",
  "boolean-null",
  "type-mutation",
  "array-boundary",
  "object-boundary",
  "composition",
] as const;

export type GenerationCategory = typeof generationCategories[number];
export type ExpectedValidity = "valid" | "invalid";

export type GenerationProvenance = {
  endpointId: string;
  source: "parameter" | "request-body";
  schemaPath: string;
  name?: string;
  location?: "path" | "query" | "header" | "cookie";
};

export type GeneratedBoundaryValue = {
  stableKey: string;
  category: GenerationCategory;
  variant: string;
  expectedValidity: ExpectedValidity;
  value: unknown;
  provenance: GenerationProvenance;
};

export type GenerationSkip = {
  stableKey: string;
  category?: GenerationCategory;
  reasonCode: string;
  reason: string;
  provenance: GenerationProvenance;
};

export type GenerationLimits = {
  maxDepth: number;
  maxNodes: number;
  maxValues: number;
  maxTextLength: number;
  maxSerializedBytes: number;
  maxArrayItems: number;
  maxObjectProperties: number;
  maxChoices: number;
  maxPatternLength: number;
};

export type BoundaryGenerationOptions = {
  seed?: string | number;
  limits?: Partial<GenerationLimits>;
  categories?: Partial<Record<GenerationCategory, boolean>>;
};

export type BoundaryGenerationResult = {
  seed: string;
  values: GeneratedBoundaryValue[];
  skips: GenerationSkip[];
  visitedNodes: number;
  serializedBytes: number;
};
