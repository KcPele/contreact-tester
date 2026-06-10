export type LeafKind = "string" | "number" | "boolean" | "null" | "object";

export type ResponseLeaf = {
  /** Dot path into the response, e.g. "data.payload.deadline". */
  path: string;
  value: unknown;
  kind: LeafKind;
};

/** Flatten a JSON response into draggable leaves (primitives only). */
export function flattenResponse(
  data: unknown,
  prefix = "",
  depth = 0
): ResponseLeaf[] {
  if (depth > 6) return [];
  if (data === null) {
    return [{ path: prefix, value: null, kind: "null" }];
  }
  if (Array.isArray(data)) {
    return data.flatMap((item, i) =>
      flattenResponse(item, prefix ? `${prefix}.${i}` : String(i), depth + 1)
    );
  }
  if (typeof data === "object") {
    return Object.entries(data).flatMap(([key, value]) =>
      flattenResponse(value, prefix ? `${prefix}.${key}` : key, depth + 1)
    );
  }
  return [
    {
      path: prefix,
      value: data,
      kind: typeof data as LeafKind,
    },
  ];
}
