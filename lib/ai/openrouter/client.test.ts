import { describe, expect, it, vi } from "vitest";
import { AiGatewayError } from "../errors";
import type { AiCompletionInput } from "../types";

vi.mock("server-only", () => ({}));

import { OpenRouterClient } from "./client";

const config = {
  apiKey: "test-openrouter-key",
  baseUrl: "https://openrouter.example/api/v1",
  appName: "Contract Tester Tests",
  appUrl: "https://contract-tester.example",
  timeoutMs: 5_000,
};

function completionInput(): AiCompletionInput<{ ok: boolean }> {
  return {
    model: "acme/model",
    messages: [{ role: "user", content: "Return JSON" }],
    output: {
      name: "result_v1",
      schema: {
        type: "object",
        properties: { ok: { type: "boolean" } },
        required: ["ok"],
        additionalProperties: false,
      },
      parse: (value) => value as { ok: boolean },
    },
    provider: { allowFallbacks: true },
    privacy: { dataCollection: "deny" },
    maxOutputTokens: 500,
  };
}

describe("OpenRouterClient", () => {
  it("fetches and normalizes the model catalogue with server attribution", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        data: [
          {
            id: "acme/model",
            name: "Acme Model",
            context_length: 32_000,
            architecture: { output_modalities: ["text"], input_modalities: ["text"] },
            supported_parameters: ["structured_outputs"],
            pricing: { prompt: "0.000001", completion: "0.000002" },
          },
        ],
      })
    );
    const client = new OpenRouterClient({ ...config, fetch: fetchMock });

    const models = await client.listModels();

    expect(models[0]).toMatchObject({
      id: "acme/model",
      capabilities: { textOutput: true, structuredOutput: true },
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      "https://openrouter.example/api/v1/models?output_modalities=all"
    );
    expect(new Headers(init?.headers)).toMatchObject({});
    expect(new Headers(init?.headers).get("authorization")).toBe(
      "Bearer test-openrouter-key"
    );
    expect(new Headers(init?.headers).get("http-referer")).toBe(
      "https://contract-tester.example/"
    );
    expect(new Headers(init?.headers).get("x-openrouter-title")).toBe(
      "Contract Tester Tests"
    );
    expect(JSON.stringify(models)).not.toContain(config.apiKey);
  });

  it("posts structured completions and returns validated usage", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        id: "generation-1",
        model: "acme/model",
        choices: [
          {
            finish_reason: "stop",
            message: { role: "assistant", content: '{"ok":true}' },
          },
        ],
        usage: {
          prompt_tokens: 4,
          completion_tokens: 2,
          total_tokens: 6,
          cost: 0.0001,
        },
      })
    );
    const client = new OpenRouterClient({ ...config, fetch: fetchMock });

    const result = await client.complete(completionInput());

    expect(result).toMatchObject({ output: { ok: true }, usage: { totalTokens: 6 } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://openrouter.example/api/v1/chat/completions");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: "acme/model",
      response_format: { type: "json_schema", json_schema: { strict: true } },
      provider: { data_collection: "deny", require_parameters: true },
    });
  });

  it("maps caller cancellation without leaking the key", async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      })
    );
    const client = new OpenRouterClient({ ...config, fetch: fetchMock });
    const pending = client.listModels({ signal: controller.signal });
    controller.abort();

    await expect(pending).rejects.toMatchObject({
      code: "cancelled",
    });
    await pending.catch((error: AiGatewayError) => {
      expect(JSON.stringify(error.toSafeJSON())).not.toContain(config.apiKey);
    });
  });

  it("distinguishes client timeouts from caller cancellation", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      })
    );
    const client = new OpenRouterClient({ ...config, fetch: fetchMock });

    await expect(client.listModels({ timeoutMs: 1 })).rejects.toMatchObject({
      code: "timed_out",
    });
  });

  it("retries the idempotent catalogue request after a transient provider error", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json(
          { error: { code: 503, message: "Temporarily unavailable" } },
          { status: 503 }
        )
      )
      .mockResolvedValueOnce(Response.json({ data: [] }));
    const client = new OpenRouterClient({
      ...config,
      fetch: fetchMock,
      retryBaseDelayMs: 0,
    });

    await expect(client.listModels()).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries a completion only after a definitive transient HTTP rejection", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ error: { message: "Unavailable" } }, { status: 503 })
      )
      .mockResolvedValueOnce(Response.json({
        id: "generation-retried",
        model: "acme/model",
        choices: [{
          finish_reason: "stop",
          message: { role: "assistant", content: '{"ok":true}' },
        }],
        usage: { prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 },
      }));
    const client = new OpenRouterClient({
      ...config,
      fetch: fetchMock,
      retryBaseDelayMs: 0,
    });

    await expect(client.complete(completionInput())).resolves.toMatchObject({
      output: { ok: true },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry an ambiguous completion transport failure", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("offline"));
    const client = new OpenRouterClient({
      ...config,
      fetch: fetchMock,
      retryBaseDelayMs: 0,
    });

    await expect(client.complete(completionInput())).rejects.toMatchObject({
      code: "network_error",
    });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("enforces one completion deadline across retry backoff", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
        Response.json(
          { error: { message: "Unavailable" } },
          { status: 503, headers: { "retry-after": "3600" } }
        )
      );
      const client = new OpenRouterClient({ ...config, fetch: fetchMock });

      const pending = client.complete({ ...completionInput(), timeoutMs: 5 });
      const rejection = expect(pending).rejects.toMatchObject({ code: "timed_out" });
      await vi.advanceTimersByTimeAsync(6);

      await rejection;
      expect(fetchMock).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects invalid completion timeouts before sending a request", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const client = new OpenRouterClient({ ...config, fetch: fetchMock });

    await expect(
      client.complete({ ...completionInput(), timeoutMs: Number.NaN })
    ).rejects.toMatchObject({ code: "policy_blocked" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
