export type BodyPathResolution =
  | { found: true; value: unknown }
  | { found: false; unsafe: boolean };

const forbiddenPathSegments = new Set(["__proto__", "prototype", "constructor"]);

export function parseBodyPathSegments(path: string): string[] | undefined {
  const normalized = path === "$" ? "" : path.replace(/^\$\.?/, "");
  if (normalized === "") return [];
  const segments: string[] = [];
  let cursor = 0;
  const token = /(?:^|\.)([^.[\]]+)|\[(\d+)\]/gy;
  while (cursor < normalized.length) {
    token.lastIndex = cursor;
    const match = token.exec(normalized);
    if (!match || match.index !== cursor) return undefined;
    segments.push(match[1] ?? match[2]);
    cursor = token.lastIndex;
  }
  return segments;
}

export function resolveBodyPath(
  body: unknown,
  path: string | undefined
): BodyPathResolution {
  if (typeof path !== "string") return { found: false, unsafe: true };
  const segments = parseBodyPathSegments(path);
  if (!segments || segments.some((segment) => forbiddenPathSegments.has(segment))) {
    return { found: false, unsafe: true };
  }

  let value = body;
  try {
    for (const segment of segments) {
      if ((typeof value !== "object" && typeof value !== "function") || value === null) {
        return { found: false, unsafe: false };
      }
      if (!Object.prototype.hasOwnProperty.call(value, segment)) {
        return { found: false, unsafe: false };
      }
      value = (value as Record<string, unknown>)[segment];
    }
    return { found: true, value };
  } catch {
    return { found: false, unsafe: true };
  }
}
