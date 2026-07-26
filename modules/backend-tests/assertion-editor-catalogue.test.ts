import { describe, expect, it } from "vitest";
import { normalizeAssertion } from "@/lib/testing/assertion-normalization";
import {
  ASSERTION_EDITOR_CATALOGUE,
  ASSERTION_GROUPS,
  assertionKindsForGroup,
} from "./assertion-editor-catalogue";

describe("assertion editor catalogue", () => {
  it("provides a valid default for every supported assertion kind", () => {
    for (const [kind, definition] of Object.entries(ASSERTION_EDITOR_CATALOGUE)) {
      const parsed = normalizeAssertion({
        id: `assertion-${kind}`,
        kind,
        label: definition.label,
        enabled: true,
        config: definition.defaultConfig,
      });
      expect(parsed, kind).toMatchObject({ ok: true });
    }
  });

  it("places every kind in exactly one visible group", () => {
    const grouped = ASSERTION_GROUPS.flatMap(assertionKindsForGroup);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect(grouped.sort()).toEqual(Object.keys(ASSERTION_EDITOR_CATALOGUE).sort());
  });
});
