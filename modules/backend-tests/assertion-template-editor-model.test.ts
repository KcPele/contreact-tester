import { describe, expect, test } from "vitest";
import { listAssertionTemplates } from "@/lib/testing/assertion-templates";
import {
  initialAssertionTemplateInputs,
  instantiateTemplateForEditor,
} from "./assertion-template-editor-model";

describe("assertion template editor model", () => {
  test("uses catalogue defaults and coerces bounded integer inputs", () => {
    const freshness = listAssertionTemplates().find(({ id }) => id === "temporal.freshness")!;
    expect(initialAssertionTemplateInputs(freshness)).toMatchObject({
      path: "data.updatedAt",
      allowFutureMs: 0,
    });

    const result = instantiateTemplateForEditor(
      "case-one",
      freshness,
      { path: "data.createdAt", maxAgeMs: "60000", allowFutureMs: "500" }
    );
    expect(result).toMatchObject({
      ok: true,
      assertions: [expect.objectContaining({
        kind: "date-freshness",
        config: { path: "data.createdAt", maxAgeMs: 60_000, allowFutureMs: 500 },
      })],
    });
  });

  test("returns an actionable message instead of adding an incomplete template", () => {
    const budget = listAssertionTemplates().find(({ id }) => id === "budget.latency")!;
    expect(instantiateTemplateForEditor("case-one", budget, { maxMs: "" })).toEqual({
      ok: false,
      message: "Maximum latency (ms) is required.",
    });
  });
});
