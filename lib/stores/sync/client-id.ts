/**
 * Per-tab client id. Sent as `x-ct-client` on every mutating sync request and
 * as `?client=` on the SSE connection, so the server never echoes a tab's own
 * mutations back to it (which would stomp newer local edits).
 */
let clientId: string | null = null;

export function getClientId(): string {
  if (!clientId) {
    clientId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2);
  }
  return clientId;
}

/** Standard headers for mutating sync fetches. */
export function syncHeaders(): Record<string, string> {
  return {
    "content-type": "application/json",
    "x-ct-client": getClientId(),
  };
}
