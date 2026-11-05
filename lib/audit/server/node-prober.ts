import "server-only";

import { Agent, fetch as undiciFetch } from "undici";
import {
  createSafeLookup,
  validateOpenApiImportUrl,
} from "@/lib/swagger/fetch-url";
import type { Prober, ProbeResponse } from "../types";

const DEFAULT_MAX_BODY_BYTES = 256 * 1024;
const USER_AGENT = "Contract-Tester-Audit/1.0 (+authorized security scan)";

/**
 * Private and loopback targets are allowed in development (scanning a local
 * API is the common case) and refused in production unless explicitly enabled,
 * so a hosted instance cannot be used to probe its own network.
 */
export function privateTargetsAllowed(environment = process.env): boolean {
  if (environment.AUDIT_ALLOW_PRIVATE_TARGETS === "true") return true;
  if (environment.AUDIT_ALLOW_PRIVATE_TARGETS === "false") return false;
  return environment.NODE_ENV !== "production";
}

export class BlockedTargetError extends Error {}

export function assertScannableUrl(value: string, allowPrivate = privateTargetsAllowed()): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BlockedTargetError("The URL is invalid.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new BlockedTargetError("Only HTTP and HTTPS targets can be scanned.");
  }
  if (allowPrivate) return url;
  try {
    return validateOpenApiImportUrl(value);
  } catch (error) {
    throw new BlockedTargetError(error instanceof Error ? error.message : "Target is not allowed.");
  }
}

async function readBounded(body: ReadableStream<Uint8Array> | null, maxBytes: number): Promise<string> {
  if (!body) return "";
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    text += decoder.decode(chunk.value, { stream: true });
    if (size >= maxBytes) {
      await reader.cancel().catch(() => undefined);
      break;
    }
  }
  return text + decoder.decode();
}

export function createNodeProber(options: { timeoutMs?: number; allowPrivate?: boolean; maxBodyBytes?: number } = {}): Prober {
  const allowPrivate = options.allowPrivate ?? privateTargetsAllowed();
  const dispatcher = new Agent({
    connect: allowPrivate ? {} : { lookup: createSafeLookup() },
    headersTimeout: options.timeoutMs ?? 10_000,
    bodyTimeout: options.timeoutMs ?? 10_000,
  });

  return async (request): Promise<ProbeResponse> => {
    const started = Date.now();
    try {
      assertScannableUrl(request.url, allowPrivate);
      const response = await undiciFetch(request.url, {
        method: request.method,
        headers: { "user-agent": USER_AGENT, accept: "*/*", ...request.headers },
        body: request.body,
        redirect: request.followRedirects ? "follow" : "manual",
        dispatcher,
        signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
      });
      const headers: Record<string, string> = {};
      response.headers.forEach((value, name) => {
        if (name !== "set-cookie") headers[name] = value;
      });
      const cookies = response.headers.getSetCookie();
      if (cookies.length) headers["set-cookie"] = cookies.join("\n");
      const body = request.method === "HEAD" ? "" : await readBounded(response.body as ReadableStream<Uint8Array> | null, options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES);
      return { status: response.status, headers, body, durationMs: Date.now() - started };
    } catch (error) {
      const message =
        error instanceof BlockedTargetError
          ? error.message
          : error instanceof Error && error.name === "TimeoutError"
            ? "Timed out"
            : "Network error";
      return { status: 0, headers: {}, body: "", durationMs: Date.now() - started, error: message };
    }
  };
}
