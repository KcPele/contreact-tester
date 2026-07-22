import { describe, expect, test } from "vitest";
import type { TestRequestRecord } from "./types";
import { materializeRequestVariant } from "./request-variants";

function request(): TestRequestRecord {
  return {
    method: "POST",
    url: "/users/42?beta=two&alpha=one&access_token=url-secret",
    headers: {
      Authorization: "Bearer header-secret",
      Cookie: "session=session-secret; theme=dark",
      "X-Required": "present",
    },
    body: JSON.stringify({ profile: { age: 42, name: "Ada" } }),
  };
}

describe("materializeRequestVariant", () => {
  test("clones the default request without mutating its definition", () => {
    const original = request();
    const result = materializeRequestVariant(original, "default");

    expect(result).toMatchObject({ supported: true, request: original });
    if (!result.supported) throw new Error("Expected supported variant");
    expect(result.request).not.toBe(original);
    result.request.headers.Authorization = "changed";
    expect(original.headers.Authorization).toBe("Bearer header-secret");
  });

  test("removes auth headers, query values, and only configured auth cookies", () => {
    const original = request();
    const result = materializeRequestVariant(
      {
        request: original,
        auth: {
          queryNames: ["access_token"],
          cookieNames: ["session"],
        },
      },
      "without-auth"
    );

    expect(result.supported).toBe(true);
    if (!result.supported) throw new Error("Expected supported variant");
    expect(result.request.headers.Authorization).toBeUndefined();
    expect(result.request.headers.Cookie).toBe("theme=dark");
    expect(result.request.url).toBe("/users/42?beta=two&alpha=one");
    expect(original).toEqual(request());
  });

  test("removes one required input in deterministic location/name order", () => {
    const result = materializeRequestVariant(
      {
        request: request(),
        inputs: [
          { location: "body", path: ["profile", "age"], name: "age", required: true },
          { location: "query", name: "beta", required: true },
          { location: "query", name: "alpha", required: true },
        ],
      },
      "missing-required"
    );

    expect(result).toMatchObject({ supported: true, selectedInput: "query:alpha" });
    if (!result.supported) throw new Error("Expected supported variant");
    expect(result.request.url).toBe(
      "/users/42?beta=two&access_token=url-secret"
    );
    expect(JSON.parse(result.request.body ?? "{}")).toEqual({
      profile: { age: 42, name: "Ada" },
    });
  });

  test("corrupts one typed input deterministically only with supporting metadata", () => {
    const result = materializeRequestVariant(
      {
        request: request(),
        inputs: [
          {
            location: "body",
            path: ["profile", "name"],
            name: "name",
            required: true,
            schemaType: "string",
          },
          {
            location: "body",
            path: ["profile", "age"],
            name: "age",
            required: true,
            schemaType: "integer",
          },
        ],
      },
      "invalid-types"
    );

    expect(result).toMatchObject({ supported: true, selectedInput: "body:age" });
    if (!result.supported) throw new Error("Expected supported variant");
    expect(JSON.parse(result.request.body ?? "{}")).toEqual({
      profile: { age: "not-an-integer", name: "Ada" },
    });
  });

  test.each([
    ["missing-required", "No representable required input"],
    ["invalid-types", "No representable typed input"],
  ] as const)("returns an explicit reason when %s is unsupported", (variant, reason) => {
    const result = materializeRequestVariant(request(), variant);
    expect(result).toEqual({ supported: false, reason });
  });

  test("does not claim without-auth support when no auth material exists", () => {
    const result = materializeRequestVariant(
      { method: "GET", url: "/health", headers: {} },
      "without-auth"
    );
    expect(result).toEqual({
      supported: false,
      reason: "No authentication material was present",
    });
  });

  test("removes configured auth cookies from every case-variant Cookie header", () => {
    const result = materializeRequestVariant(
      {
        request: {
          method: "GET",
          url: "/users",
          headers: {
            Cookie: "session=one; theme=dark",
            cookie: "session=two; route=a",
          },
        },
        auth: { cookieNames: ["session"] },
      },
      "without-auth"
    );
    expect(result).toMatchObject({
      supported: true,
      request: { headers: { Cookie: "theme=dark", cookie: "route=a" } },
    });
  });

  test("uses the body path as a stable tie-breaker for same-name inputs", () => {
    const input = {
      request: {
        method: "POST",
        url: "/items",
        headers: {},
        body: JSON.stringify({ alpha: { id: 1 }, beta: { id: 2 } }),
      },
      inputs: [
        { location: "body" as const, name: "id", path: ["beta", "id"], required: true },
        { location: "body" as const, name: "id", path: ["alpha", "id"], required: true },
      ],
    };
    const first = materializeRequestVariant(input, "missing-required");
    const second = materializeRequestVariant(
      { ...input, inputs: [...input.inputs].reverse() },
      "missing-required"
    );
    expect(first).toEqual(second);
    if (!first.supported) throw new Error("Expected supported variant");
    expect(JSON.parse(first.request.body ?? "{}")).toEqual({
      alpha: {},
      beta: { id: 2 },
    });
  });

  test("does not claim support when a configured auth cookie is absent", () => {
    const result = materializeRequestVariant(
      {
        request: {
          method: "GET",
          url: "/health",
          headers: { Cookie: "theme=dark" },
        },
        auth: { cookieNames: ["session"] },
      },
      "without-auth"
    );
    expect(result).toEqual({
      supported: false,
      reason: "No authentication material was present",
    });
  });

  test("returns unsupported rather than removing undescribed cookies", () => {
    const result = materializeRequestVariant(
      {
        method: "GET",
        url: "/health",
        headers: { Cookie: "theme=dark" },
      },
      "without-auth"
    );
    expect(result).toEqual({
      supported: false,
      reason: "Authentication cookie names are not described",
    });
  });
});
