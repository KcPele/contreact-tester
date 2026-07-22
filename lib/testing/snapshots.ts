function assertSnapshotValue(
  value: unknown,
  ancestors = new WeakSet<object>()
): void {
  if ((typeof value !== "object" && typeof value !== "function") || value === null) {
    return;
  }
  if (typeof value === "function") {
    throw new TypeError("Snapshots support data values only");
  }
  if (ancestors.has(value)) {
    throw new TypeError("Snapshots do not support circular values");
  }
  const prototype = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) {
    throw new TypeError("Snapshots support plain JSON-compatible objects only");
  }
  ancestors.add(value);
  for (const child of Object.values(value)) assertSnapshotValue(child, ancestors);
  ancestors.delete(value);
}

export function deepFreeze<T>(value: T): T {
  if ((typeof value !== "object" && typeof value !== "function") || value === null) {
    return value;
  }
  if (Object.isFrozen(value)) return value;

  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

export function immutableSnapshot<T>(value: T): T {
  assertSnapshotValue(value);
  return deepFreeze(structuredClone(value));
}
