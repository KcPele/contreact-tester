import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { AiGatewayError } from "@/lib/ai/errors";
import type { AiModelGateway } from "@/lib/ai/gateway";
import type { AiCompletionInput, AiCompletionResult, NormalizedAiModel } from "@/lib/ai/types";
import type { GenerateTestDraftRequest } from "@/lib/ai/schemas/generate-test-request";
import { generateAiTestDrafts } from "./generate-tests";

const secret = "sk-live-never-send-this";

function request(): GenerateTestDraftRequest {
  return {
    model: "acme/structured",
    fallbackModels: [],
    operation: {
      endpointId: "endpoint-1",
      method: "GET",
      path: "/users/{id}",
      operationId: "getUser",
      summary: "Get user",
      description: "Get one user",
      tags: ["users"],
      parameters: [
        {
          name: "Authorization",
          location: "header",
          required: true,
          description: "Bearer token",
          schema: { type: "string" },
          example: `Bearer ${secret}`,
        },
      ],
      authentication: [{ kind: "bearer", location: "header", name: "Authorization" }],
      requestBody: null,
      responses: [{
        status: "200",
        description: "User",
        contentType: "application/json",
        schema: { type: "object", properties: { id: { type: "string" } } },
        example: { id: "user-1", token: secret },
      }],
    },
    goals: ["happy-path", "schema-conformance"],
    limits: {
      maxCases: 4,
      maxAssertionsPerCase: 5,
      maxOutputTokens: 1_000,
      maxTotalTokens: 5_000,
      maxCostUsd: 0.1,
      timeoutMs: 10_000,
    },
    provider: {
      allowFallbacks: false,
      maxPromptUsdPerMillionTokens: 10,
      maxCompletionUsdPerMillionTokens: 20,
    },
    privacy: {
      dataCollection: "deny",
      zeroDataRetention: true,
      shareRequestBodies: false,
      shareResponseBodies: true,
    },
  };
}

function model(): NormalizedAiModel {
  return {
    id: "acme/structured",
    authorId: "acme",
    name: "Structured",
    deprecated: false,
    contextLength: 32_000,
    maxOutputTokens: 8_000,
    inputModalities: ["text"],
    outputModalities: ["text"],
    supportedParameters: ["structured_outputs"],
    capabilities: {
      textOutput: true,
      jsonMode: true,
      structuredOutput: true,
      tools: false,
    },
    pricing: {
      promptUsdPerMillionTokens: 1,
      completionUsdPerMillionTokens: 2,
      cacheReadUsdPerMillionTokens: null,
      cacheWriteUsdPerMillionTokens: null,
      requestUsd: null,
      imageUsd: null,
    },
  };
}

function completion<T>(output: T): AiCompletionResult<T> {
  return {
    id: "request-123",
    requestedModel: "acme/structured",
    resolvedModel: "acme/structured-v2",
    provider: "provider-a",
    output,
    toolCalls: [],
    finishReason: "stop",
    usage: {
      promptTokens: 100,
      completionTokens: 50,
      reasoningTokens: 0,
      cachedTokens: 0,
      totalTokens: 150,
    },
    cost: { reportedUsd: 0.002 },
    durationMs: 500,
  };
}

function gateway(output: unknown) {
  let captured: AiCompletionInput<unknown> | undefined;
  const completeMock = vi.fn();
  const complete: AiModelGateway["complete"] = async <T>(input: AiCompletionInput<T>) => {
    completeMock(input);
    captured = input as AiCompletionInput<unknown>;
    return completion(output as T);
  };
  const value: AiModelGateway = {
    listModels: vi.fn(async () => [model()]),
    complete,
  };
  return { value, complete: completeMock, captured: () => captured };
}

const proposed = {
  cases: [{
    title: "Returns a user",
    purpose: "Verify the documented success response.",
    risk: "low",
    safety: "read-only",
    coverageLabels: ["happy-path", "schema"],
    requestVariant: "default",
    assertions: [{
      kind: "status-equals",
      label: "Returns 200",
      path: null,
      expected: 200,
    }],
    preconditions: [],
    cleanupNeeds: [],
    rationale: "The operation documents a 200 response.",
    evidenceReferences: ["response:200"],
    assumptions: [],
  }],
  coverageNotes: ["Success response covered."],
  warnings: [],
};

describe("generateAiTestDrafts", () => {
  it("sanitizes context and returns review-only drafts with stable provenance", async () => {
    const mocked = gateway(proposed);

    const result = await generateAiTestDrafts(request(), mocked.value, {
      now: () => new Date("2026-07-22T12:00:00.000Z"),
      userId: "ai-user-hash",
      signal: new AbortController().signal,
    });

    expect(result).toMatchObject({
      draftOnly: true,
      requiresReview: true,
      drafts: [{ testCase: { enabled: false, source: "generated" } }],
      provenance: {
        requestedModel: "acme/structured",
        resolvedModel: "acme/structured-v2",
        provider: "provider-a",
        promptName: "api-test-draft-generation",
        promptVersion: "1.1.0",
        requestId: "request-123",
        generatedAt: "2026-07-22T12:00:00.000Z",
        usage: { totalTokens: 150 },
        cost: { reportedUsd: 0.002 },
      },
    });
    const sent = mocked.captured();
    expect(sent).toMatchObject({
      model: "acme/structured",
      provider: request().provider,
      privacy: request().privacy,
      timeoutMs: 10_000,
      maxOutputTokens: 1_000,
      userId: "ai-user-hash",
      signal: expect.any(AbortSignal),
    });
    expect(JSON.stringify(sent?.messages)).not.toContain(secret);
    expect(result.warnings).toEqual(expect.arrayContaining([
      expect.stringMatching(/sensitive header/i),
      expect.stringMatching(/redacted/i),
    ]));
  });

  it("blocks projected token spend before model completion", async () => {
    const mocked = gateway(proposed);
    const constrained = request();
    constrained.limits.maxOutputTokens = 500;
    constrained.limits.maxTotalTokens = 512;

    await expect(generateAiTestDrafts(constrained, mocked.value)).rejects.toMatchObject({
      code: "budget_exceeded",
    });
    expect(mocked.complete).not.toHaveBeenCalled();
  });

  it("rejects incompatible models before completion", async () => {
    const mocked = gateway(proposed);
    vi.mocked(mocked.value.listModels).mockResolvedValue([
      { ...model(), capabilities: { ...model().capabilities, structuredOutput: false } },
    ]);

    await expect(generateAiTestDrafts(request(), mocked.value)).rejects.toBeInstanceOf(
      AiGatewayError
    );
    expect(mocked.complete).not.toHaveBeenCalled();
  });

  it("names the property that disqualified the model, not just the category", async () => {
    // The failure that cost a debugging session on 2026-07-29: the model
    // existed and was configured, but no endpoint supported structured output.
    const mocked = gateway(proposed);
    vi.mocked(mocked.value.listModels).mockResolvedValue([
      { ...model(), capabilities: { ...model().capabilities, structuredOutput: false } },
    ]);

    const error = await generateAiTestDrafts(request(), mocked.value).then(
      () => undefined,
      (thrown: unknown) => thrown as AiGatewayError
    );
    expect(error?.code).toBe("model_unavailable");
    expect(error?.reasons).toContain("structured_output_required");
    expect(error?.reasons).not.toContain("model_not_listed");
  });

  it("distinguishes a model that is simply not in the catalogue", async () => {
    const mocked = gateway(proposed);
    vi.mocked(mocked.value.listModels).mockResolvedValue([]);

    const error = await generateAiTestDrafts(request(), mocked.value).then(
      () => undefined,
      (thrown: unknown) => thrown as AiGatewayError
    );
    expect(error?.reasons).toEqual(["model_not_listed"]);
  });

  it("rejects a completion whose reported usage exceeds the request budget", async () => {
    const expensiveGateway: AiModelGateway = {
      listModels: async () => [model()],
      complete: async <T>() => ({
        ...completion(proposed as T),
        cost: { reportedUsd: 1 },
      }),
    };

    await expect(generateAiTestDrafts(request(), expensiveGateway)).rejects.toMatchObject({
      code: "budget_exceeded",
    });
  });

  it("records estimated cost and an explicit provider when upstream omits both", async () => {
    const unpricedGateway: AiModelGateway = {
      listModels: async () => [model()],
      complete: async <T>() => ({
        ...completion(proposed as T),
        provider: undefined,
        cost: {},
      }),
    };

    const result = await generateAiTestDrafts(request(), unpricedGateway);

    expect(result.provenance).toMatchObject({
      provider: "unknown",
      cost: {},
      costSource: "estimated",
      effectiveCostUsd: expect.any(Number),
    });
    expect(result.provenance.effectiveCostUsd).toBeGreaterThan(0);
  });
});
