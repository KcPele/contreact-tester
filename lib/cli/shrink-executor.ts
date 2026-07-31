import type { TestRequestRecord } from "@/lib/testing/types";
import type { ShrinkExecutor } from "./run-analysis";

/**
 * Replays an already-materialised request verbatim.
 *
 * Shrinking works on the request the run actually sent, so nothing is
 * re-derived from the endpoint: no placeholder substitution, no variant
 * materialisation, no mutation plan. Re-deriving would change the request in
 * ways unrelated to the reduction under test, and the minimal repro would stop
 * being a repro.
 */
export function createShrinkExecutor({
  timeoutMs,
  fetchImplementation = fetch,
}: {
  timeoutMs: number;
  fetchImplementation?: typeof fetch;
}): ShrinkExecutor {
  return async (request: TestRequestRecord) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const started = performance.now();
    try {
      const response = await fetchImplementation(request.url, {
        method: request.method,
        headers: request.headers,
        body: request.body,
        signal: controller.signal,
        redirect: "manual",
      });
      const text = await response.text();
      let body: unknown = undefined;
      if (text.length > 0) {
        try {
          body = JSON.parse(text) as unknown;
        } catch {
          body = text;
        }
      }
      return {
        status: response.status,
        headers: Object.fromEntries(response.headers.entries()),
        body,
        durationMs: Math.round(performance.now() - started),
      };
    } catch {
      // A transport error during shrinking is not the failure being minimised,
      // so the reduction is simply rejected rather than reported as a repro.
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  };
}
