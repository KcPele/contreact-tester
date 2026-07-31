import { describe, expect, it, vi } from "vitest";
import type { AiModelGateway } from "@/lib/ai/gateway";
import type { SupervisedAgentToolExecutor } from "./agent-tool-types";

vi.mock("server-only", () => ({}));

import { readSupervisedAgentConfig, selectSupervisedAgentModel } from "./agent-config";
import { runSupervisedAgent } from "./agent-service";

const config = readSupervisedAgentConfig({
  OPENROUTER_AGENT_MODEL: "safe/default",
  OPENROUTER_AGENT_ALLOWED_MODELS: "safe/default,safe/alternate",
  OPENROUTER_AGENT_ALLOWED_PROVIDERS: "provider-a",
});

const request = {
  backendId: "backend-a",
  objective: "List tests",
  limits: {
    maxModelRequests: 2, maxToolTurns: 2, maxTestRequests: 2,
    maxTokens: 1_000, maxCostUsd: 0.5, maxElapsedMs: 10_000, maxOutputTokens: 256,
  },
};

describe("supervised agent server configuration", () => {
  it("uses a server default and accepts only explicitly allowlisted request models", () => {
    expect(selectSupervisedAgentModel(undefined, config)).toBe("safe/default");
    expect(selectSupervisedAgentModel("safe/alternate", config)).toBe("safe/alternate");
    expect(() => selectSupervisedAgentModel("unsafe/model", config)).toThrow(
      expect.objectContaining({ code: "policy_blocked" })
    );
    expect(config.privacy).toEqual({
      dataCollection: "deny", zeroDataRetention: true,
      shareRequestBodies: false, shareResponseBodies: false,
    });
  });

  it("rejects models without structured output and tools before the agent loop", async () => {
    const gateway = {
      listModels: vi.fn().mockResolvedValue([{
        id: "safe/default", authorId: "safe", name: "Default", deprecated: false,
        contextLength: 10_000, maxOutputTokens: 2_000, inputModalities: ["text"], outputModalities: ["text"],
        supportedParameters: [], capabilities: { textOutput: true, jsonMode: true, structuredOutput: true, tools: false },
        pricing: { promptUsdPerMillionTokens: 1, completionUsdPerMillionTokens: 2, cacheReadUsdPerMillionTokens: null, cacheWriteUsdPerMillionTokens: null, requestUsd: null, imageUsd: null },
      }]),
      complete: vi.fn(),
    } as unknown as AiModelGateway;
    const executor = { execute: vi.fn() } as unknown as SupervisedAgentToolExecutor;

    await expect(runSupervisedAgent(request, gateway, executor, config, {
      signal: new AbortController().signal, teamId: "team-a", userId: "user-a",
      policy: {
        backendId: "backend-a", environment: "staging", allowedEndpoints: [],
        allowedTests: [], allowedSuites: [], allowedRuns: [], approvals: [],
        approvalScope: "scope-team-a-user-a",
        evaluatedAt: "2026-07-26T00:00:00.000Z", maxRequests: 2,
      },
    })).rejects.toMatchObject({ code: "model_unavailable" });
    expect(gateway.complete).not.toHaveBeenCalled();
  });

  it("charges catalogue lookup against the overall elapsed-time ceiling", async () => {
    let clock = 0;
    const now = vi.spyOn(Date, "now").mockImplementation(() => clock);
    const gateway = {
      listModels: vi.fn().mockImplementation(() => {
        clock = 10_001;
        return [{
          id: "safe/default", authorId: "safe", name: "Default", deprecated: false,
          contextLength: 10_000, maxOutputTokens: 2_000,
          inputModalities: ["text"], outputModalities: ["text"], supportedParameters: [],
          capabilities: { textOutput: true, jsonMode: true, structuredOutput: true, tools: true },
          pricing: { promptUsdPerMillionTokens: 1, completionUsdPerMillionTokens: 2, cacheReadUsdPerMillionTokens: null, cacheWriteUsdPerMillionTokens: null, requestUsd: null, imageUsd: null },
        }];
      }),
      complete: vi.fn(),
    } as unknown as AiModelGateway;
    const executor = { execute: vi.fn() } as unknown as SupervisedAgentToolExecutor;
    await expect(runSupervisedAgent(request, gateway, executor, config, {
      signal: new AbortController().signal, teamId: "team-a", userId: "user-a",
      policy: {
        backendId: "backend-a", environment: "staging", allowedEndpoints: [],
        allowedTests: [], allowedSuites: [], allowedRuns: [], approvals: [],
        approvalScope: "scope", evaluatedAt: "2026-07-26T00:00:00.000Z", maxRequests: 2,
      },
    })).rejects.toMatchObject({ code: "timed_out" });
    expect(gateway.complete).not.toHaveBeenCalled();
    now.mockRestore();
  });
});

describe("model configuration on a fresh install", () => {
  it("does not demand an agent model when only the general default is set", () => {
    // explain-failure and coverage-gaps use no tools, but they read this
    // config. Requiring an *agent* model made them fail closed on a fresh
    // install with a message that pointed at the wrong setting.
    const config = readSupervisedAgentConfig({ AI_DEFAULT_MODEL: "openai/gpt-4o" });
    expect(config.defaultModel).toBe("openai/gpt-4o");
    expect(config.allowedModels).toEqual(["openai/gpt-4o"]);
  });

  it("falls back to a structured-output model when nothing is configured", () => {
    expect(readSupervisedAgentConfig({}).defaultModel).toBe("openai/gpt-4o-mini");
  });

  it("prefers an explicit agent model over the general default", () => {
    const config = readSupervisedAgentConfig({
      AI_DEFAULT_MODEL: "openai/gpt-4o-mini",
      OPENROUTER_AGENT_MODEL: "openai/gpt-4o",
    });
    expect(config.defaultModel).toBe("openai/gpt-4o");
  });

  it("still rejects an agent model outside an explicit allowlist", () => {
    expect(() =>
      readSupervisedAgentConfig({
        OPENROUTER_AGENT_MODEL: "openai/gpt-4o",
        OPENROUTER_AGENT_ALLOWED_MODELS: "openai/gpt-4o-mini",
      })
    ).toThrow();
  });
});
