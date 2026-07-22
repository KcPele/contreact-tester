import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { AiGatewayError } from "../errors";
import { readOpenRouterConfiguration } from "./config";

describe("readOpenRouterConfiguration", () => {
  it("reports an absent key as unconfigured", () => {
    expect(readOpenRouterConfiguration({})).toEqual({ configured: false });
  });

  it("validates configured server environment without exposing the key in errors", () => {
    const apiKey = "environment-secret-key";
    expect(() =>
      readOpenRouterConfiguration({
        OPENROUTER_API_KEY: apiKey,
        OPENROUTER_APP_URL: "not-a-url",
      })
    ).toThrow(AiGatewayError);

    try {
      readOpenRouterConfiguration({
        OPENROUTER_API_KEY: apiKey,
        OPENROUTER_APP_URL: "not-a-url",
      });
    } catch (error) {
      expect(JSON.stringify((error as AiGatewayError).toSafeJSON())).not.toContain(apiKey);
    }
  });

  it("requires the application URL whenever the gateway is configured", () => {
    expect(() =>
      readOpenRouterConfiguration({ OPENROUTER_API_KEY: "configured-key" })
    ).toThrow(AiGatewayError);
  });

  it("normalizes valid defaults and overrides", () => {
    const state = readOpenRouterConfiguration({
      OPENROUTER_API_KEY: "configured-key",
      OPENROUTER_APP_NAME: "Test App",
      OPENROUTER_APP_URL: "https://example.com/app",
      OPENROUTER_TIMEOUT_MS: "45000",
    });

    expect(state).toMatchObject({
      configured: true,
      config: {
        baseUrl: "https://openrouter.ai/api/v1",
        appName: "Test App",
        appUrl: "https://example.com/app",
        timeoutMs: 45_000,
      },
    });
  });
});
