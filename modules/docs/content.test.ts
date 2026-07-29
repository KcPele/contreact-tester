import { describe, expect, test } from "vitest";
import { DOC_SECTIONS } from "./content";

describe("in-app documentation", () => {
  test("keeps section anchors unique and navigation-safe", () => {
    const ids = DOC_SECTIONS.map((section) => section.id);

    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))).toBe(true);
    expect(DOC_SECTIONS.every((section) => section.paragraphs.length > 0)).toBe(true);
  });

  test("documents the complete automated backend-testing workflow", () => {
    const ids = new Set(DOC_SECTIONS.map((section) => section.id));

    const required = [
      "testing-overview",
      "swagger-import",
      "test-generation",
      "assertions",
      "suites-workflows",
      "running-tests",
      "reports-quality",
      "ai-automation",
      "portable-projects",
    ];

    expect(required.every((id) => ids.has(id))).toBe(true);
  });
});
