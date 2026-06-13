import { EventEmitter } from "events";

export type EventMessage = {
  event: string;
  data: unknown;
  timestamp: number;
  /** Per-tab id of the client that caused the mutation — lets that tab skip its own echo. */
  originId?: string;
  /**
   * When set, the SSE route only forwards the message to connections whose
   * user is listed. Powers invites (one user) and session rooms (members).
   */
  recipients?: string[];
};

// Next.js bundles route handlers into separate module graphs (and re-evaluates
// them on dev hot-reload), so a plain module-level emitter would give each
// route its own hub and events would never reach the SSE subscribers.
// Anchoring the hub on globalThis guarantees a single process-wide instance.
const globalForEvents = globalThis as unknown as { __ctEventHub?: EventEmitter };

function getHub(): EventEmitter {
  if (!globalForEvents.__ctEventHub) {
    const hub = new EventEmitter();
    hub.setMaxListeners(0); // unlimited — one listener per open SSE connection
    globalForEvents.__ctEventHub = hub;
  }
  return globalForEvents.__ctEventHub;
}

/** Reads the per-tab client id sent by sync fetches so emits can carry it. */
export function originFrom(request: Request): string | undefined {
  return request.headers.get("x-ct-client") ?? undefined;
}

export function emit(
  teamId: string,
  event: string,
  data: unknown,
  originId?: string,
  recipients?: string[]
) {
  getHub().emit(teamId, {
    event,
    data,
    timestamp: Date.now(),
    originId,
    recipients,
  } satisfies EventMessage);
}

export function subscribe(
  teamId: string,
  listener: (msg: EventMessage) => void
): () => void {
  const hub = getHub();
  hub.on(teamId, listener);
  return () => {
    hub.off(teamId, listener);
  };
}
