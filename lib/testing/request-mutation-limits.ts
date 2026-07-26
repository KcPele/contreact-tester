export const REQUEST_MUTATION_LIMITS = {
  maxMutations: 20,
  maxPathDepth: 32,
  maxNameLength: 256,
  maxValueDepth: 16,
  maxValueBytes: 16_384,
  maxPlanBytes: 65_536,
  maxUrlBytes: 32_768,
  maxBodyBytes: 1_048_576,
  maxHeaderCount: 200,
  maxHeaderValueBytes: 16_384,
  maxArrayItems: 10_000,
} as const;

export function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}
