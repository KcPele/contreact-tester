export type RetryPolicy = {
  maxAttempts: number;
  retryTransport?: boolean;
  retryTimeout?: boolean;
  retryStatuses?: readonly number[];
  delayMs?: number;
};

export type ResolvedRetryPolicy = {
  maxAttempts: number;
  retryTransport: boolean;
  retryTimeout: boolean;
  retryStatuses: ReadonlySet<number>;
  delayMs: number;
};

export function resolveRetryPolicy(
  policy: RetryPolicy | undefined
): ResolvedRetryPolicy {
  if (!policy) {
    return {
      maxAttempts: 1,
      retryTransport: false,
      retryTimeout: false,
      retryStatuses: new Set(),
      delayMs: 0,
    };
  }
  const maxAttempts = Number.isInteger(policy.maxAttempts)
    ? Math.max(1, policy.maxAttempts)
    : 1;
  const delayMs =
    typeof policy.delayMs === "number" &&
    Number.isFinite(policy.delayMs) &&
    policy.delayMs > 0
      ? policy.delayMs
      : 0;
  return {
    maxAttempts,
    retryTransport: policy.retryTransport === true,
    retryTimeout: policy.retryTimeout === true,
    retryStatuses: new Set(
      (policy.retryStatuses ?? []).filter(
        (status) => Number.isInteger(status) && status >= 100 && status <= 599
      )
    ),
    delayMs,
  };
}

export function shouldRetryError(
  code: "transport" | "timeout" | "canceled" | "configuration",
  policy: ResolvedRetryPolicy
): boolean {
  if (code === "canceled" || code === "configuration") return false;
  return code === "timeout" ? policy.retryTimeout : policy.retryTransport;
}

export function shouldRetryStatus(
  status: number,
  policy: ResolvedRetryPolicy
): boolean {
  return policy.retryStatuses.has(status);
}
