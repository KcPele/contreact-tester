import { describe, expect, test } from "vitest";
import { immutableSnapshot } from "./snapshots";

describe("immutableSnapshot", () => {
  test("deeply freezes JSON-compatible data", () => {
    const snapshot = immutableSnapshot({ nested: [{ value: 1 }] });

    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.nested)).toBe(true);
    expect(Object.isFrozen(snapshot.nested[0])).toBe(true);
  });

  test.each([
    new Map([["key", "value"]]),
    new Set(["value"]),
    new Date("2026-07-22T00:00:00.000Z"),
    new Uint8Array([1]),
  ])("rejects unsupported mutable built-ins", (value) => {
    expect(() => immutableSnapshot(value)).toThrow(
      "Snapshots support plain JSON-compatible objects only"
    );
  });
});
