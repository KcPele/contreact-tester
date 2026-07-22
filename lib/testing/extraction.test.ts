import { describe, expect, test } from "vitest";
import type { TestResponseRecord } from "./types";
import {
  applyResponseExtractions,
  extractResponseVariable,
  type ResponseExtraction,
} from "./extraction";

const response: TestResponseRecord = {
  status: 200,
  headers: { "X-Request-ID": "req-1", Authorization: "Bearer secret" },
  body: { data: { user: { id: 7, token: "raw-token" } } },
  durationMs: 10,
};

describe("extractResponseVariable", () => {
  test("extracts a typed JSON body path with secret metadata", () => {
    const extraction: ResponseExtraction = {
      id: "token",
      variable: "authToken",
      source: { kind: "body", path: "data.user.token" },
      valueType: "string",
      secret: true,
    };

    expect(extractResponseVariable(response, extraction)).toEqual({
      success: true,
      extractionId: "token",
      variable: {
        name: "authToken",
        value: "raw-token",
        displayValue: "[REDACTED]",
        secret: true,
        source: "body:data.user.token",
      },
    });
  });

  test("reads headers case-insensitively and marks credential headers secret", () => {
    const result = extractResponseVariable(response, {
      id: "authorization",
      variable: "authorization",
      source: { kind: "header", name: "authorization" },
      valueType: "string",
    });

    expect(result).toMatchObject({
      success: true,
      variable: { value: "Bearer secret", displayValue: "[REDACTED]", secret: true },
    });
  });

  test("infers secrets from common body keys and configured header names", () => {
    const bodyResult = extractResponseVariable(response, {
      id: "token",
      variable: "token",
      source: { kind: "body", path: "data.user.token" },
    });
    const headerResult = extractResponseVariable(
      {
        ...response,
        headers: { "X-Internal-Session": "raw-session" },
      },
      {
        id: "session",
        variable: "session",
        source: { kind: "header", name: "x-internal-session" },
      },
      { sensitiveHeaderNames: ["X-Internal-Session"] }
    );

    expect(bodyResult).toMatchObject({
      success: true,
      variable: { displayValue: "[REDACTED]", secret: true },
    });
    expect(headerResult).toMatchObject({
      success: true,
      variable: { displayValue: "[REDACTED]", secret: true },
    });
  });

  test("rejects non-JSON runtime values explicitly", () => {
    const result = extractResponseVariable(
      { ...response, body: { createdAt: new Date() } },
      {
        id: "created-at",
        variable: "createdAt",
        source: { kind: "body", path: "createdAt" },
      }
    );

    expect(result).toMatchObject({ success: false, code: "type" });
  });

  test.each([
    [
      { id: "missing", variable: "id", source: { kind: "body", path: "data.missing" } },
      "missing",
    ],
    [
      {
        id: "type",
        variable: "id",
        source: { kind: "body", path: "data.user.id" },
        valueType: "string",
      },
      "type",
    ],
    [
      { id: "unsafe", variable: "id", source: { kind: "body", path: "__proto__.id" } },
      "invalid-path",
    ],
    [
      { id: "variable", variable: "__proto__", source: { kind: "body", path: "data.user.id" } },
      "invalid-variable",
    ],
  ] as const)("returns an explicit %s extraction error", (extraction, code) => {
    expect(extractResponseVariable(response, extraction)).toMatchObject({
      success: false,
      code,
    });
  });
});

describe("applyResponseExtractions", () => {
  test("returns an immutable updated context and preserves failures", () => {
    const context = {
      existing: {
        name: "existing",
        value: "kept",
        displayValue: "kept",
        secret: false,
        source: "initial",
      },
    };
    const applied = applyResponseExtractions(context, response, [
      {
        id: "id",
        variable: "userId",
        source: { kind: "body", path: "data.user.id" },
        valueType: "integer",
      },
      {
        id: "missing",
        variable: "missing",
        source: { kind: "header", name: "x-missing" },
      },
    ]);

    expect(applied.context).toMatchObject({
      existing: { value: "kept" },
      userId: { value: 7, displayValue: 7, secret: false },
    });
    expect(applied.results.map((result) => result.success)).toEqual([true, false]);
    expect(context).not.toHaveProperty("userId");
    expect(Object.isFrozen(applied.context)).toBe(true);
  });
});
