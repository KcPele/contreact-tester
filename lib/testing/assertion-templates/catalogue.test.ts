import { describe, expect, it } from "vitest";
import { listAssertionTemplates } from "./index";

describe("assertion template catalogue", () => {
  it("lists an immutable, uniquely identified professional backend catalogue", () => {
    const templates = listAssertionTemplates();
    const ids = templates.map((template) => template.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual([...ids].sort());
    expect(ids).toEqual(expect.arrayContaining([
      "cache.no-store", "collection.unique-items", "cookie.http-only",
      "cors.allow-origin", "envelope.error-message", "envelope.success-data",
      "lifecycle.sunset", "observability.request-id", "pagination.items",
      "protocol.json-content", "rate-limit.remaining", "resource.identifier-format",
      "security.hsts", "temporal.freshness", "budget.latency", "budget.payload",
    ]));
    expect(new Set(templates.map((template) => template.category))).toEqual(new Set([
      "budget", "cache", "collection", "cookie", "cors", "envelope", "lifecycle",
      "observability", "pagination", "protocol", "rate-limit", "resource", "security",
      "temporal",
    ]));
    expect(Object.isFrozen(templates)).toBe(true);
    expect(Object.isFrozen(templates[0])).toBe(true);
  });

  it("explains every customizable input without exposing builders or example values", () => {
    const templates = listAssertionTemplates();
    const inputs = templates.flatMap((template) => template.inputs);
    expect(inputs.length).toBeGreaterThan(10);
    expect(inputs.every((input) => input.label.length > 0 && input.description.length > 0))
      .toBe(true);
    expect(JSON.stringify(templates)).not.toMatch(/example|secret|authorization/i);
    expect(templates.find((template) => template.id === "cors.allow-origin"))
      .toMatchObject({ inputs: [{ key: "allowedOrigin", required: true, kind: "origin" }] });
  });
});
