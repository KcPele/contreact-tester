import { describe, expect, test } from "vitest";
import type { TestRequestRecord, TestResponseRecord } from "./types";
import {
  REDACTED,
  redactAndBoundRequest,
  redactAndBoundResponse,
  redactText,
} from "./evidence";

describe("evidence redaction", () => {
  test("redacts headers, cookies, URL credentials/query secrets, and encoded values", () => {
    const request: TestRequestRecord = {
      method: "POST",
      url: "https://alice:password@example.com/s%40cret?access_token=a%20b&note=s%40cret",
      headers: {
        AUTHORIZATION: "Bearer a b",
        Cookie: "session=abc; theme=dark",
        "X-Trace": "safe",
        "X-s@cret": "hidden-name",
      },
      body: JSON.stringify({ ok: true }),
    };

    const stored = redactAndBoundRequest(request, {
      secretValues: ["a b", "s@cret"],
    });

    expect(stored.url).not.toContain("alice");
    expect(stored.url).not.toContain("password");
    expect(stored.url).not.toContain("a%20b");
    expect(stored.url).not.toContain("s%40cret");
    expect(stored.headers).toEqual({
      AUTHORIZATION: REDACTED,
      Cookie: REDACTED,
      "X-Trace": "safe",
      "X-[REDACTED]": "hidden-name",
    });
  });

  test("redacts common secret keys and configured values in nested JSON", () => {
    const response: TestResponseRecord = {
      status: 200,
      headers: { "SeT-CoOkIe": "session=abc", "x-safe": "visible" },
      body: {
        password: "hunter2",
        nested: [
          { access_token: "token" },
          { note: "key=s@cret", "s@cret": "key-secret" },
        ],
      },
      durationMs: 12,
    };

    const stored = redactAndBoundResponse(response, {
      secretValues: ["s@cret"],
    });

    expect(stored.headers["SeT-CoOkIe"]).toBe(REDACTED);
    expect(stored.body).toEqual({
      password: REDACTED,
      nested: [
        { access_token: REDACTED },
        { note: `key=${REDACTED}`, [REDACTED]: "key-secret" },
      ],
    });
    expect(response.body).toMatchObject({ password: "hunter2" });
  });

  test("redacts configured secrets from error strings", () => {
    expect(redactText("Request failed for s%40cret and s@cret", {
      secretValues: ["s@cret"],
    })).toBe(`Request failed for ${REDACTED} and ${REDACTED}`);
    expect(redactText("Authorization: Bearer abc.def token=xyz")).toBe(
      `Authorization: Bearer ${REDACTED} token=${REDACTED}`
    );
  });
});

describe("evidence bounds", () => {
  test("bounds request bodies and headers with explicit truncation metadata", () => {
    const stored = redactAndBoundRequest(
      {
        method: "POST",
        url: "/upload",
        headers: { A: "123456789", B: "second", C: "third" },
        body: "abcdefghijklmnopqrstuvwxyz",
      },
      { maxBodyBytes: 12, maxHeaderCount: 2, maxHeaderValueBytes: 5 }
    );

    expect(new TextEncoder().encode(stored.body ?? "").byteLength).toBeLessThanOrEqual(12);
    expect(Object.keys(stored.headers)).toHaveLength(2);
    expect(stored.truncation).toEqual({
      body: { originalBytes: 26, storedBytes: 12 },
      headers: {
        originalCount: 3,
        storedCount: 2,
        omittedCount: 1,
        truncatedValueNames: ["A", "B"],
      },
    });
  });

  test("bounds oversized structured response bodies", () => {
    const stored = redactAndBoundResponse(
      {
        status: 200,
        headers: {},
        body: { values: ["one", "two", "three", "four"] },
        durationMs: 4,
      },
      { maxBodyBytes: 20 }
    );

    expect(typeof stored.body).toBe("string");
    expect(new TextEncoder().encode(stored.body as string).byteLength).toBe(20);
    expect(stored.truncation?.body?.originalBytes).toBeGreaterThan(20);
  });

  test("persists only JSON-safe exact payload-size evidence", () => {
    const base: TestResponseRecord = {
      status: 200, headers: {}, body: null, durationMs: 1,
    };
    expect(redactAndBoundResponse({ ...base, bodyBytes: 42 }).bodyBytes).toBe(42);
    expect(redactAndBoundResponse({ ...base, bodyBytes: Number.NaN }).bodyBytes).toBeUndefined();
    expect(redactAndBoundResponse({ ...base, bodyBytes: -1 }).bodyBytes).toBeUndefined();
  });
});
