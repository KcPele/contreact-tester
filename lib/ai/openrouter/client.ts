import "server-only";

import type { AiModelGateway } from "../gateway";
import { AiGatewayError } from "../errors";
import type {
  AiCompletionInput,
  AiCompletionResult,
  NormalizedAiModel,
} from "../types";
import { buildOpenRouterChatRequest, parseOpenRouterCompletion } from "./completion";
import type { OpenRouterConfig } from "./config";
import {
  invalidOpenRouterOutput,
  mapOpenRouterHttpError,
  mapOpenRouterTransportError,
} from "./errors";
import { normalizeOpenRouterModel } from "./normalize-model";
import { openRouterCompletionTimeoutSchema } from "./request-schema";
import { openRouterModelsResponseSchema } from "./schemas";

const MAX_CATALOGUE_PAGES = 10;
const CATALOGUE_MAX_RETRIES = 2;
const COMPLETION_MAX_RETRIES = 2;
const DEFAULT_RETRY_BASE_DELAY_MS = 250;

export type OpenRouterClientOptions = OpenRouterConfig & {
  fetch?: typeof fetch;
  retryBaseDelayMs?: number;
};

type RequestOptions = {
  method?: "GET" | "POST";
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
};

export class OpenRouterClient implements AiModelGateway {
  readonly #apiKey: string;
  readonly #baseUrl: string;
  readonly #appName: string;
  readonly #appUrl: string;
  readonly #timeoutMs: number;
  readonly #fetch: typeof fetch;
  readonly #retryBaseDelayMs: number;

  constructor(options: OpenRouterClientOptions) {
    this.#apiKey = options.apiKey;
    this.#baseUrl = options.baseUrl.replace(/\/$/, "");
    this.#appName = options.appName;
    this.#appUrl = options.appUrl;
    this.#timeoutMs = options.timeoutMs;
    this.#fetch = options.fetch ?? fetch;
    this.#retryBaseDelayMs = Math.min(
      Math.max(options.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS, 0),
      10_000
    );
  }

  async listModels(options: {
    signal?: AbortSignal;
    timeoutMs?: number;
  } = {}): Promise<NormalizedAiModel[]> {
    const models: NormalizedAiModel[] = [];
    let nextUrl: string | undefined = `${this.#baseUrl}/models?output_modalities=all`;
    const allowedOrigin = new URL(this.#baseUrl).origin;
    const allowedPath = new URL(`${this.#baseUrl}/models`).pathname;

    for (let page = 0; nextUrl && page < MAX_CATALOGUE_PAGES; page += 1) {
      const value = await this.#requestCataloguePage(nextUrl, options);
      const parsed = openRouterModelsResponseSchema.safeParse(value);
      if (!parsed.success) throw invalidOpenRouterOutput(parsed.error);
      models.push(...parsed.data.data.map((model) => normalizeOpenRouterModel(model)));

      const next = parsed.data.links?.next;
      if (!next) break;
      const resolved = new URL(next, this.#baseUrl);
      if (resolved.origin !== allowedOrigin || resolved.pathname !== allowedPath) {
        throw invalidOpenRouterOutput();
      }
      nextUrl = resolved.toString();
    }
    return models;
  }

  async complete<T>(input: AiCompletionInput<T>): Promise<AiCompletionResult<T>> {
    const startedAt = Date.now();
    const timeout = openRouterCompletionTimeoutSchema.safeParse(
      input.timeoutMs ?? this.#timeoutMs
    );
    if (!timeout.success) {
      throw new AiGatewayError({
        code: "policy_blocked",
        message: "AI completion timeout is outside the supported range.",
        cause: timeout.error,
      });
    }
    const deadlineAt = startedAt + timeout.data;
    const requestOptions: RequestOptions = {
      method: "POST",
      body: buildOpenRouterChatRequest(input),
      signal: input.signal,
      timeoutMs: timeout.data,
    };
    const value = await this.#requestWithRetries(
      `${this.#baseUrl}/chat/completions`,
      requestOptions,
      COMPLETION_MAX_RETRIES,
      // Retry only definitive HTTP rejections that occurred before inference.
      // Ambiguous transport failures may already be billable and are not retried.
      (error) => error.status === 429 || error.status === 503,
      deadlineAt
    );
    return parseOpenRouterCompletion(value, input, Date.now() - startedAt);
  }

  async #requestCataloguePage(
    url: string,
    options: Omit<RequestOptions, "method" | "body">
  ): Promise<unknown> {
    return this.#requestWithRetries(
      url,
      options,
      CATALOGUE_MAX_RETRIES,
      (error) => ["rate_limited", "provider_error", "network_error"].includes(error.code)
    );
  }

  async #requestWithRetries(
    url: string,
    options: RequestOptions,
    maxRetries: number,
    isRetryable: (error: AiGatewayError) => boolean,
    deadlineAt?: number
  ): Promise<unknown> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        const remainingMs = deadlineAt === undefined
          ? undefined
          : Math.max(deadlineAt - Date.now(), 0);
        if (remainingMs === 0) throw this.#timeoutError();
        return await this.#requestJson(url, {
          ...options,
          timeoutMs: remainingMs === undefined
            ? options.timeoutMs
            : Math.min(options.timeoutMs ?? this.#timeoutMs, remainingMs),
        });
      } catch (error) {
        if (
          !(error instanceof AiGatewayError) ||
          !isRetryable(error) ||
          attempt >= maxRetries
        ) throw error;
        const exponentialDelay =
          this.#retryBaseDelayMs * 2 ** attempt * (0.75 + Math.random() * 0.5);
        await this.#waitForRetry(
          error.retryAfterMs ?? exponentialDelay,
          options.signal,
          deadlineAt
        );
      }
    }
  }

  async #waitForRetry(
    delayMs: number,
    signal?: AbortSignal,
    deadlineAt?: number
  ): Promise<void> {
    if (signal?.aborted) {
      throw mapOpenRouterTransportError({ error: signal.reason, cancelled: true, timedOut: false });
    }
    const remainingMs = deadlineAt === undefined
      ? Number.POSITIVE_INFINITY
      : Math.max(deadlineAt - Date.now(), 0);
    if (remainingMs === 0) throw this.#timeoutError();
    if (delayMs <= 0) return;
    const boundedDelayMs = Math.min(delayMs, remainingMs);
    await new Promise<void>((resolve, reject) => {
      const finish = () => {
        signal?.removeEventListener("abort", onCancel);
        if (boundedDelayMs >= remainingMs) reject(this.#timeoutError());
        else resolve();
      };
      const timer = setTimeout(finish, boundedDelayMs);
      const onCancel = () => {
        clearTimeout(timer);
        reject(
          mapOpenRouterTransportError({
            error: signal?.reason,
            cancelled: true,
            timedOut: false,
          })
        );
      };
      signal?.addEventListener("abort", onCancel, { once: true });
    });
  }

  #timeoutError(): AiGatewayError {
    return mapOpenRouterTransportError({
      error: new DOMException("Timed out", "TimeoutError"),
      cancelled: false,
      timedOut: true,
    });
  }

  async #requestJson(url: string, options: RequestOptions): Promise<unknown> {
    const controller = new AbortController();
    let timedOut = false;
    const onCancel = () => controller.abort(options.signal?.reason);
    if (options.signal?.aborted) onCancel();
    else options.signal?.addEventListener("abort", onCancel, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new DOMException("Timed out", "TimeoutError"));
    }, options.timeoutMs ?? this.#timeoutMs);

    try {
      const response = await this.#fetch(url, {
        method: options.method ?? "GET",
        headers: this.#headers(options.body !== undefined),
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal,
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw mapOpenRouterHttpError({
          status: response.status,
          headers: response.headers,
          body,
        });
      }
      return body;
    } catch (error) {
      if (error instanceof AiGatewayError) throw error;
      throw mapOpenRouterTransportError({
        error,
        cancelled: options.signal?.aborted === true && !timedOut,
        timedOut,
      });
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onCancel);
    }
  }

  #headers(hasBody: boolean): Headers {
    const headers = new Headers({
      Authorization: `Bearer ${this.#apiKey}`,
      "X-OpenRouter-Title": this.#appName,
    });
    if (hasBody) headers.set("Content-Type", "application/json");
    headers.set("HTTP-Referer", new URL(this.#appUrl).toString());
    return headers;
  }
}
