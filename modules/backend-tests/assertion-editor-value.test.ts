import { describe, expect, it } from "vitest";
import {
  assertionFieldText,
  isInvalidAssertionField,
  parseAssertionField,
  updateAssertionConfig,
} from "./assertion-editor-value";

describe("assertion editor values", () => {
  it("retains malformed JSON and status input for correction", () => {
    const json = parseAssertionField("json", "{");
    const statuses = parseAssertionField("statuses", "200, nope");
    expect(isInvalidAssertionField(json)).toBe(true);
    expect(assertionFieldText("json", json)).toBe("{");
    expect(isInvalidAssertionField(statuses)).toBe(true);
  });

  it("parses finite numbers, statuses, and JSON without coercing invalid input", () => {
    expect(parseAssertionField("number", "1.5")).toBe(1.5);
    expect(parseAssertionField("number", "")).toBeUndefined();
    expect(parseAssertionField("statuses", "200, 204")).toEqual([200, 204]);
    expect(parseAssertionField("json", "[1, true]")).toEqual([1, true]);
  });

  it("switches discriminated configs without retaining stale fields", () => {
    expect(updateAssertionConfig("payload-size", { operator: "lte", value: 10 }, "operator", "between"))
      .toEqual({ operator: "between", min: 0, max: 1_048_576 });
    expect(updateAssertionConfig("cookie-attribute", { name: "sid", attribute: "path", value: "/" }, "attribute", "secure"))
      .toEqual({ name: "sid", attribute: "secure", value: true });
  });
});
