import { describe, expect, test } from "vitest";
import { ASSERTION_EDITOR_CATALOGUE } from "@/modules/backend-tests/assertion-editor-catalogue";
import { CONTRACT_ASSERTION_CATALOGUE } from "@/modules/contract/assertion-catalogue";
import { DOC_SECTIONS } from "./content";
import { DOC_DETAILS, getDocDetail } from "./detail-content";
import { ASSERTION_DOC_KINDS } from "./details/assertions";
import { CONTRACT_ASSERTION_DOC_KINDS } from "./details/contract-testing";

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

  test("links only substantial summaries to complete detail pages", () => {
    const linked = DOC_SECTIONS.filter((section) => section.detailSlug);

    // Every link resolves, so a missing page fails the build rather than 404s.
    for (const section of linked) {
      const detail = getDocDetail(section.detailSlug!);
      expect(detail?.overviewSectionId).toBe(section.id);
      expect(detail?.sections.length).toBeGreaterThan(0);
    }

    // And every detail belongs to a real overview section. A reference area
    // carries several details under one section, so this is no longer 1:1 —
    // but an orphaned page still has to fail.
    const sectionIds = new Set(DOC_SECTIONS.map((section) => section.id));
    for (const detail of DOC_DETAILS) {
      expect(sectionIds.has(detail.overviewSectionId)).toBe(true);
    }
  });

  test("keeps detail routes and their local section anchors unique", () => {
    const slugs = DOC_DETAILS.map((detail) => detail.slug);

    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs.every((slug) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))).toBe(true);
    for (const detail of DOC_DETAILS) {
      const ids = detail.sections.map((section) => section.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  test("documents every assertion available in the test editor", () => {
    expect([...ASSERTION_DOC_KINDS].sort()).toEqual(
      Object.keys(ASSERTION_EDITOR_CATALOGUE).sort()
    );
  });

  test("documents every assertion available in the contract test editor", () => {
    expect([...CONTRACT_ASSERTION_DOC_KINDS].sort()).toEqual(
      Object.keys(CONTRACT_ASSERTION_CATALOGUE).sort()
    );
  });
});
