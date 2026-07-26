import { describe, expect, test } from "vitest";
import { extractBoundedSchemaMetadata } from "./schema-metadata";

describe("extractBoundedSchemaMetadata", () => {
  test("retains generation constraints and resolves local references", () => {
    const definitions: Record<string, unknown> = {
      "#/User": {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", minLength: 2, maxLength: 40 },
          role: { type: "string", enum: ["admin", "member"] },
        },
      },
    };
    expect(extractBoundedSchemaMetadata(
      { $ref: "#/User" },
      { resolveLocalRef: (reference) => definitions[reference] }
    )).toEqual(definitions["#/User"]);
  });

  test("omits recursive references and unsafe property names", () => {
    const warnings: string[] = [];
    const schema: Record<string, unknown> = {
      type: "object",
      properties: Object.fromEntries([
        ["safe", { type: "string" }],
        ["__proto__", { type: "string" }],
        ["child", { $ref: "#/Node" }],
      ]),
    };
    const result = extractBoundedSchemaMetadata({ $ref: "#/Node" }, {
      resolveLocalRef: () => schema,
      onWarning: (warning) => warnings.push(warning),
    });
    expect(result).toEqual({
      type: "object",
      properties: { safe: { type: "string" } },
    });
    expect(warnings).toContain(
      "A recursive or external schema reference was omitted from test metadata."
    );
  });

  test("bounds oversized schema metadata instead of persisting it", () => {
    const warnings: string[] = [];
    const result = extractBoundedSchemaMetadata({
      type: "object",
      properties: Object.fromEntries(
        Array.from({ length: 100 }, (_, index) => [
          `field${index}`,
          { type: "string", description: "x".repeat(2_000) },
        ])
      ),
    }, {
      resolveLocalRef: () => undefined,
      onWarning: (warning) => warnings.push(warning),
    });
    expect(result).toBeUndefined();
    expect(warnings.at(-1)).toContain("storage limit");
  });
});
