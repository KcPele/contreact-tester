/**
 * Minimal in-memory rate limiter for the auth endpoints. Good enough for a
 * single-instance internal tool — swap for Redis if this ever scales out.
 */
type Bucket = { count: number; resetAt: number };

const globalForRateLimit = globalThis as unknown as {
  __ctRateLimit?: Map<string, Bucket>;
};

const buckets = (globalForRateLimit.__ctRateLimit ??= new Map());

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

export function rateLimitKey(request: Request, scope: string): string {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "unknown";
  return `${scope}:${ip}`;
}

/** Returns true when the caller is over the limit. */
export function isRateLimited(key: string): boolean {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || now > bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    // Opportunistic cleanup so the map can't grow unbounded.
    if (buckets.size > 1000) {
      for (const [k, b] of buckets) {
        if (now > b.resetAt) buckets.delete(k);
      }
    }
    return false;
  }

  bucket.count += 1;
  return bucket.count > MAX_ATTEMPTS;
}
