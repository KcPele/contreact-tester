import { describe, expect, test } from "vitest";
import { resolveTemplate, resolveTemplateValue } from "./template-resolver";

const context = {
  environment: { baseUrl: "https://staging.example.com", tenant: "acme" },
  data: { userId: "42" },
  secrets: { apiKey: "super-secret" },
};

describe("template resolver", () => {
  test("resolves explicit environment, data, and secret variables", () => {
    expect(resolveTemplate(
      "{{env.baseUrl}}/users/{{data.userId}}?tenant={{env.tenant}}&key={{secret.apiKey}}",
      context
    )).toEqual({
      ok: true,
      value: "https://staging.example.com/users/42?tenant=acme&key=super-secret",
      secretValues: ["super-secret"],
    });
  });

  test("returns every missing variable without partially resolving", () => {
    expect(resolveTemplate("{{env.missing}}/{{data.none}}/{{env.missing}}", context))
      .toEqual({
        ok: false,
        errors: [
          { expression: "env.missing", message: "Missing environment variable: missing" },
          { expression: "data.none", message: "Missing data variable: none" },
        ],
      });
  });

  test.each(["{{foo.bar}}", "{{env.}}", "prefix {{env.host"])(
    "rejects malformed or unsupported syntax: %s",
    (template) => {
      expect(resolveTemplate(template, context)).toMatchObject({
        ok: false,
        errors: [{ message: expect.stringContaining("Invalid template expression") }],
      });
    }
  );

  test("aggregates invalid syntax with missing variables", () => {
    expect(resolveTemplate("{{env.missing}}/{{foo.bar}}", context)).toMatchObject({
      ok: false,
      errors: [
        { expression: "foo.bar" },
        { expression: "env.missing" },
      ],
    });
  });

  test("does not interpret braces introduced by a resolved value", () => {
    expect(resolveTemplate("{{env.literal}}", {
      ...context,
      environment: { literal: "keep {{these}} braces" },
    })).toEqual({ ok: true, value: "keep {{these}} braces", secretValues: [] });
  });

  test("resolves nested expected values without mutating input", () => {
    const input = { owner: "{{data.userId}}", nested: ["{{env.tenant}}"] };
    const result = resolveTemplateValue(input, context);

    expect(result).toEqual({
      ok: true,
      value: { owner: "42", nested: ["acme"] },
      secretValues: [],
    });
    expect(input).toEqual({ owner: "{{data.userId}}", nested: ["{{env.tenant}}"] });
  });
});
