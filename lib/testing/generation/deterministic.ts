export function stableHash(input: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function stableKey(identity: string): string {
  const forward = stableHash(identity).toString(36).padStart(7, "0");
  const reverse = stableHash(Array.from(identity).reverse().join("")).toString(36).padStart(7, "0");
  return `boundary-${forward}${reverse}`;
}

export function seededInteger(seed: string, identity: string, maximum: number): number {
  if (maximum <= 0) return 0;
  return stableHash(`${seed}:${identity}`) % maximum;
}

export function seededText(
  seed: string,
  identity: string,
  length: number
): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let state = stableHash(`${seed}:${identity}`) || 1;
  let value = "";
  for (let index = 0; index < length; index += 1) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    value += alphabet[(state >>> 0) % alphabet.length];
  }
  return value;
}
