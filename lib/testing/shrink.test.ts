import { describe, expect, it } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import {
  failureSignature,
  shrinkCandidates,
  shrinkFailingRequest,
  signaturesMatch,
  type FailureSignature,
} from "./shrink";
import type { TestCaseRunResult, TestRequestRecord } from "./types";

function failing(overrides: Partial<TestCaseRunResult> = {}): TestCaseRunResult {
  return {
    id: "result-1",
    testCaseId: "case-1",
    endpointId: "endpoint-1",
    testCaseName: "generated boundary case",
    status: "failed",
    startedAt: "2026-07-31T00:00:00.000Z",
    completedAt: "2026-07-31T00:00:01.000Z",
    durationMs: 12,
    response: { status: 500, headers: {}, body: null, durationMs: 12 },
    assertionResults: [
      { assertionId: "a-1", label: "status is 200", kind: "status-equals", passed: false, message: "" },
      { assertionId: "a-2", label: "body has id", kind: "body-path-exists", passed: true, message: "" },
    ],
    ...overrides,
  };
}

function request(overrides: Partial<TestRequestRecord> = {}): TestRequestRecord {
  return {
    method: "POST",
    url: "/posts?draft=1&expand=author&trace=on",
    headers: {
      "content-type": "application/json",
      "x-request-id": "abc",
      "x-experiment": "on",
    },
    body: JSON.stringify({
      title: "a long generated title",
      views: 42,
      tags: ["a", "b"],
      author: { name: "generated", email: "who@example.com" },
    }),
    ...overrides,
  };
}

const signature: FailureSignature = { status: 500, failedAssertionIds: ["a-1"] };

describe("failure signature", () => {
  it("records status and the failed assertions only", () => {
    expect(failureSignature(failing())).toEqual(signature);
  });

  it("is undefined for a passing result", () => {
    expect(failureSignature(failing({ status: "passed" }))).toBeUndefined();
  });

  it("distinguishes a different status and a different assertion set", () => {
    expect(signaturesMatch(signature, { status: 404, failedAssertionIds: ["a-1"] })).toBe(false);
    expect(signaturesMatch(signature, { status: 500, failedAssertionIds: ["a-2"] })).toBe(false);
    expect(signaturesMatch(signature, { status: 500, failedAssertionIds: ["a-1"] })).toBe(true);
  });
});

describe("candidates", () => {
  it("offers query, body, and header removals in a fixed order", () => {
    const kinds = shrinkCandidates(request()).map((candidate) => candidate.kind);
    expect(kinds.indexOf("remove-query")).toBeLessThan(kinds.indexOf("remove-body-field"));
    expect(kinds.lastIndexOf("remove-body-field")).toBeLessThan(kinds.indexOf("remove-header"));
  });

  it("never proposes removing a credential or a structural header", () => {
    const targets = shrinkCandidates(
      request({
        headers: { authorization: "Bearer x", "content-type": "application/json", cookie: "s=1" },
        url: "/posts?api_key=secret&page=2",
      })
    ).map((candidate) => candidate.target);
    expect(targets).not.toContain("header.authorization");
    expect(targets).not.toContain("header.content-type");
    expect(targets).not.toContain("header.cookie");
    expect(targets).not.toContain("query.api_key");
    expect(targets).toContain("query.page");
  });

  it("keeps required inputs and simplifies required body fields instead", () => {
    const endpoint: EndpointConfig = {
      id: "endpoint-1",
      name: "Create post",
      method: "POST",
      url: "/posts",
      body: "",
      parameterDefinitions: [
        { name: "draft", location: "query", required: true },
        { name: "x-request-id", location: "header", required: true },
      ],
      requestBodyDefinition: {
        required: true,
        schema: { type: "object", required: ["title"] },
      },
    };
    const candidates = shrinkCandidates(request(), endpoint);
    const targets = candidates.map((candidate) => candidate.target);
    expect(targets).not.toContain("query.draft");
    expect(targets).not.toContain("header.x-request-id");
    // A required body field is never removed, only weakened to a simpler value.
    expect(
      candidates.filter(
        (candidate) => candidate.target === "body.title" && candidate.kind === "remove-body-field"
      )
    ).toEqual([]);
    expect(
      candidates.some(
        (candidate) => candidate.kind === "simplify-value" && candidate.target === "body.title"
      )
    ).toBe(true);
  });
});

describe("shrinking", () => {
  it("removes everything in one request when nothing was needed", async () => {
    const result = await shrinkFailingRequest({
      result: failing(),
      request: request(),
      verify: async () => signature,
    });
    expect(result?.verifications).toBe(1);
    expect(result?.rejected).toBe(0);
    expect(result?.request.body).toBe("{}");
    expect(result?.request.url).toBe("/posts");
  });

  it("keeps only the field the failure needs", async () => {
    const shrunk = await shrinkFailingRequest({
      result: failing(),
      request: request(),
      // The failure only reproduces while views is present.
      verify: async (candidate) => {
        const body = JSON.parse(candidate.body ?? "{}") as Record<string, unknown>;
        return body.views === 42 ? signature : undefined;
      },
    });
    const body = JSON.parse(shrunk?.request.body ?? "{}") as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(["views"]);
    expect(shrunk?.request.url).toBe("/posts");
    expect(shrunk?.applied.some((reduction) => reduction.target === "body.views")).toBe(false);
  });

  it("reverts a reduction that changes the failure", async () => {
    const shrunk = await shrinkFailingRequest({
      result: failing(),
      request: request({ url: "/posts?draft=1", headers: {}, body: JSON.stringify({ a: 1 }) }),
      // Removing the query parameter turns a 500 into a 404: a different bug.
      verify: async (candidate) =>
        candidate.url.includes("draft=1")
          ? signature
          : { status: 404, failedAssertionIds: ["a-1"] },
    });
    expect(shrunk?.request.url).toBe("/posts?draft=1");
    expect(shrunk?.applied.map((reduction) => reduction.target)).toEqual(["body.a"]);
  });

  it("stops at the budget and says so", async () => {
    const shrunk = await shrinkFailingRequest({
      result: failing(),
      request: request(),
      // Only the untouched request reproduces, so every candidate is rejected.
      verify: async (candidate) =>
        candidate.body === request().body && candidate.url === request().url
          ? signature
          : undefined,
      options: { budget: 3 },
    });
    expect(shrunk?.verifications).toBe(3);
    expect(shrunk?.budgetExhausted).toBe(true);
    expect(shrunk?.applied).toEqual([]);
  });

  it("returns nothing for a result that did not fail", async () => {
    const shrunk = await shrinkFailingRequest({
      result: failing({ status: "passed" }),
      request: request(),
      verify: async () => signature,
    });
    expect(shrunk).toBeUndefined();
  });

  it("is deterministic", async () => {
    const verify = async (candidate: TestRequestRecord) => {
      const body = JSON.parse(candidate.body ?? "{}") as Record<string, unknown>;
      return body.views === 42 && candidate.url.includes("expand=author") ? signature : undefined;
    };
    const first = await shrinkFailingRequest({ result: failing(), request: request(), verify });
    const second = await shrinkFailingRequest({ result: failing(), request: request(), verify });
    expect(first?.request).toEqual(second?.request);
    expect(first?.applied).toEqual(second?.applied);
  });
});
