export type LeafKind =
  | "string"
  | "number"
  | "bigint"
  | "boolean"
  | "null"
  | "object"
  | "array";

export type ResponseLeaf = {
  /** Dot path into the response, e.g. "data.payload.deadline". */
  path: string;
  value: unknown;
  kind: LeafKind;
  /** True for object/array nodes (whole-subtree drags). */
  isBranch?: boolean;
};

/**
 * Flatten a JSON value into draggable leaves. With `includeBranches`,
 * object/array nodes are also emitted (before their children) so whole
 * subtrees can be dragged onto array/json fields.
 */
export function flattenResponse(
  data: unknown,
  prefix = "",
  depth = 0,
  includeBranches = false
): ResponseLeaf[] {
  if (depth > 6) return [];
  if (data === null) {
    return [{ path: prefix, value: null, kind: "null" }];
  }
  if (Array.isArray(data)) {
    const children = data.flatMap((item, i) =>
      flattenResponse(
        item,
        prefix ? `${prefix}.${i}` : String(i),
        depth + 1,
        includeBranches
      )
    );
    return includeBranches && prefix
      ? [{ path: prefix, value: data, kind: "array", isBranch: true }, ...children]
      : children;
  }
  if (typeof data === "object") {
    const children = Object.entries(data).flatMap(([key, value]) =>
      flattenResponse(
        value,
        prefix ? `${prefix}.${key}` : key,
        depth + 1,
        includeBranches
      )
    );
    return includeBranches && prefix
      ? [{ path: prefix, value: data, kind: "object", isBranch: true }, ...children]
      : children;
  }
  return [
    {
      path: prefix,
      value: data,
      kind: typeof data as LeafKind,
    },
  ];
}
