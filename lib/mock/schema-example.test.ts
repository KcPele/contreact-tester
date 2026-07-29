import { describe, expect, it } from "vitest";
import { schemaExample } from "./schema-example";

describe("schemaExample", () => {
  it("is deterministic for the same schema and seed", () => {
    const schema = { type: "object", required: ["name"], properties: { name: { type: "string" } } };

    expect(schemaExample(schema, { seed: "a" })).toEqual(schemaExample(schema, { seed: "a" }));
  });

  it("varies with the seed so different endpoints do not collide", () => {
    const schema = { type: "string" };

    expect(schemaExample(schema, { seed: "a" })).not.toEqual(schemaExample(schema, { seed: "b" }));
  });

  it("prefers a declared example, then default, then const", () => {
    expect(schemaExample({ type: "string", example: "given" })).toBe("given");
    expect(schemaExample({ type: "string", default: "fallback" })).toBe("fallback");
    expect(schemaExample({ type: "string", const: "fixed" })).toBe("fixed");
  });

  it("selects a member of an enum", () => {
    const value = schemaExample({ enum: ["red", "green", "blue"] });

    expect(["red", "green", "blue"]).toContain(value);
  });

  it("emits only required properties when a schema declares them", () => {
    const value = schemaExample({
      type: "object",
      required: ["id"],
      properties: { id: { type: "integer" }, optional: { type: "string" } },
    }) as Record<string, unknown>;

    expect(Object.keys(value)).toEqual(["id"]);
    expect(typeof value.id).toBe("number");
  });

  it("honours numeric bounds", () => {
    const value = schemaExample({ type: "integer", minimum: 10, maximum: 12 }) as number;

    expect(value).toBeGreaterThanOrEqual(10);
    expect(value).toBeLessThanOrEqual(12);
    expect(Number.isInteger(value)).toBe(true);
  });

  it("honours string length bounds", () => {
    const value = schemaExample({ type: "string", minLength: 5, maxLength: 5 }) as string;

    expect(value).toHaveLength(5);
  });

  it("produces recognisable values for common formats", () => {
    expect(schemaExample({ type: "string", format: "date-time" })).toBe("2026-01-01T00:00:00.000Z");
    expect(schemaExample({ type: "string", format: "email" })).toMatch(/@example\.test$/);
    expect(schemaExample({ type: "string", format: "uuid" })).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/
    );
  });

  it("respects minItems without exceeding the array cap", () => {
    const single = schemaExample({ type: "array", items: { type: "string" } }) as unknown[];
    expect(single).toHaveLength(1);

    const capped = schemaExample({
      type: "array",
      minItems: 50,
      items: { type: "string" },
    }) as unknown[];
    expect(capped.length).toBeLessThanOrEqual(2);
  });

  it("merges allOf branches and takes the first of anyOf/oneOf", () => {
    const merged = schemaExample({
      allOf: [
        { type: "object", required: ["a"], properties: { a: { type: "string", const: "A" } } },
        { type: "object", required: ["b"], properties: { b: { type: "string", const: "B" } } },
      ],
    });

    expect(merged).toEqual({ a: "A", b: "B" });
    expect(schemaExample({ oneOf: [{ type: "string", const: "first" }, { type: "integer" }] }))
      .toBe("first");
  });

  it("terminates on a cyclic schema instead of overflowing", () => {
    const node: Record<string, unknown> = { type: "object", required: ["child"] };
    node.properties = { child: node };

    expect(() => schemaExample(node)).not.toThrow();
  });

  it("stops at the depth limit", () => {
    let schema: Record<string, unknown> = { type: "string" };
    for (let index = 0; index < 30; index += 1) {
      schema = { type: "object", required: ["next"], properties: { next: schema } };
    }

    expect(() => schemaExample(schema)).not.toThrow();
  });

  it("returns null for a schema that is not an object", () => {
    expect(schemaExample(null)).toBeNull();
    expect(schemaExample("not-a-schema")).toBeNull();
  });
});
