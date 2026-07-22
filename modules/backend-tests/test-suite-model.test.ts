import { describe, expect, test } from "vitest";
import { moveOrderedCase, suiteDraftSchema, toggleOrderedCase } from "./test-suite-model";

describe("suite authoring model", () => {
  test("requires a name, at least one case, and unique references", () => {
    expect(suiteDraftSchema.safeParse({
      name: "",
      description: "",
      testCaseIds: [],
      stopOnFailure: false,
    }).success).toBe(false);
    expect(suiteDraftSchema.safeParse({
      name: "Smoke",
      description: "",
      testCaseIds: ["one", "one"],
      stopOnFailure: false,
    }).success).toBe(false);
    expect(suiteDraftSchema.safeParse({
      name: "Smoke",
      description: "",
      testCaseIds: ["one", "two"],
      stopOnFailure: true,
    }).success).toBe(true);
  });

  test("adds once, removes fully, and preserves insertion order", () => {
    const added = toggleOrderedCase(["one"], "two", true);
    expect(toggleOrderedCase(added, "two", true)).toEqual(["one", "two"]);
    expect(toggleOrderedCase(["one", "two", "two"], "two", false))
      .toEqual(["one"]);
  });

  test("moves cases to clamped deterministic positions", () => {
    expect(moveOrderedCase(["one", "two", "three"], "three", 0))
      .toEqual(["three", "one", "two"]);
    expect(moveOrderedCase(["three", "one", "two"], "three", 99))
      .toEqual(["one", "two", "three"]);
    expect(moveOrderedCase(["one", "two"], "missing", 0))
      .toEqual(["one", "two"]);
  });
});
