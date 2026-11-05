import type { Prober, ProbeResponse } from "./types";

/**
 * Wraps a prober with a hard request budget and a counter. A scan that would
 * exceed its budget gets an error response instead of sending more traffic.
 */
export function budgetedProber(prober: Prober, maxRequests: number) {
  let sent = 0;
  const send: Prober = async (request) => {
    if (sent >= maxRequests) {
      return { status: 0, headers: {}, body: "", durationMs: 0, error: "Request budget exhausted" } satisfies ProbeResponse;
    }
    sent += 1;
    return prober(request);
  };
  return { send, count: () => sent };
}

/** Runs `worker` over `items` with at most `limit` in flight. */
export async function mapLimited<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const lanes = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index]!, index);
    }
  });
  await Promise.all(lanes);
  return results;
}
