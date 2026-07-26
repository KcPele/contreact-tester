import type { GenerationLimits } from "./types";

type SnapshotFailure = { ok: false; reasonCode: string; reason: string };
type SnapshotSuccess = { ok: true; value: unknown; serialized: string; bytes: number };
export type SnapshotResult = SnapshotFailure | SnapshotSuccess;

const unsafeKeys = new Set(["__proto__", "prototype", "constructor"]);

export function snapshotJsonValue(input: unknown, limits: GenerationLimits): SnapshotResult {
  let nodes = 0;
  const ancestors = new WeakSet<object>();

  const fail = (reasonCode: string, reason: string): SnapshotFailure => ({ ok: false, reasonCode, reason });
  const walk = (value: unknown, depth: number): SnapshotFailure | { ok: true; value: unknown } => {
    nodes += 1;
    if (nodes > limits.maxNodes) return fail("max-nodes", "A value exceeded the configured node limit.");
    if (depth > limits.maxDepth) return fail("max-depth", "A value exceeded the configured depth limit.");
    if (value === null || typeof value === "boolean") return { ok: true, value };
    if (typeof value === "number") {
      return Number.isFinite(value)
        ? { ok: true, value }
        : fail("non-finite-value", "NaN and infinity are not valid JSON and were skipped.");
    }
    if (typeof value === "string") {
      return Array.from(value).length <= limits.maxTextLength
        ? { ok: true, value }
        : fail("max-text-length", "A value exceeded the configured text limit.");
    }
    if (typeof value !== "object") return fail("unserializable-value", "The value is not JSON serializable.");
    if (ancestors.has(value)) return fail("unserializable-value", "A cyclic value was skipped.");
    ancestors.add(value);
    if (Array.isArray(value)) {
      if (value.length > limits.maxArrayItems) {
        ancestors.delete(value);
        return fail("max-array-items", "A value exceeded the configured array-item limit.");
      }
      const output: unknown[] = [];
      for (let index = 0; index < value.length; index += 1) {
        const child = walk(value[index], depth + 1);
        if (!child.ok) return child;
        output.push(child.value);
      }
      ancestors.delete(value);
      return { ok: true, value: output };
    }
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== null && prototype !== Object.prototype) {
      ancestors.delete(value);
      return fail("unsafe-prototype", "Only plain JSON objects are accepted.");
    }
    const output: Record<string, unknown> = Object.create(null);
    let properties = 0;
    for (const key in value) {
      if (!Object.hasOwn(value, key)) continue;
      properties += 1;
      if (properties > limits.maxObjectProperties) return fail("max-object-properties", "A value exceeded the configured property limit.");
      if (unsafeKeys.has(key)) return fail("unsafe-property", `Property ${key} is unsafe and was skipped.`);
      if (Array.from(key).length > limits.maxTextLength) return fail("max-text-length", "A property name exceeded the configured text limit.");
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !("value" in descriptor)) return fail("unsafe-accessor", "Accessor properties are not evaluated.");
      const child = walk(descriptor.value, depth + 1);
      if (!child.ok) return child;
      output[key] = child.value;
    }
    ancestors.delete(value);
    return { ok: true, value: output };
  };

  try {
    const snapshot = walk(input, 0);
    if (!snapshot.ok) return snapshot;
    const serialized = JSON.stringify(snapshot.value);
    const bytes = new TextEncoder().encode(serialized).byteLength;
    if (bytes > limits.maxSerializedBytes) {
      return fail("max-serialized-bytes", "A value exceeded the configured serialized-byte limit.");
    }
    return { ok: true, value: snapshot.value, serialized, bytes };
  } catch {
    return fail("schema-processing-error", "Malformed value access was rejected safely.");
  }
}
