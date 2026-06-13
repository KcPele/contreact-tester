import { emit } from "@/lib/events";

/**
 * In-memory presence registry, fed by the SSE route: a user is online while
 * at least one of their event streams is open. Lives on globalThis for the
 * same reason as the event hub — route bundles must share one instance.
 */
export type PresenceMember = {
  userId: string;
  name: string;
  email: string;
  online: boolean;
  /** Last reported app route, e.g. "/contract/abc" — for "go to their page". */
  route: string | null;
  /** Live session the member is currently in, if any. */
  sessionId: string | null;
};

type PresenceEntry = {
  name: string;
  email: string;
  clientIds: Set<string>;
  route: string | null;
};

const globalForPresence = globalThis as unknown as {
  __ctPresence?: Map<string, Map<string, PresenceEntry>>;
};

const teams = (globalForPresence.__ctPresence ??= new Map());

function teamMap(teamId: string): Map<string, PresenceEntry> {
  let map = teams.get(teamId);
  if (!map) {
    map = new Map();
    teams.set(teamId, map);
  }
  return map;
}

export function registerConnection(
  teamId: string,
  user: { userId: string; name: string; email: string },
  clientId: string
) {
  const map = teamMap(teamId);
  const entry = map.get(user.userId);
  if (entry) {
    entry.clientIds.add(clientId);
    entry.name = user.name;
  } else {
    map.set(user.userId, {
      name: user.name,
      email: user.email,
      clientIds: new Set([clientId]),
      route: null,
    });
  }
  broadcastPresence(teamId);
}

export function unregisterConnection(
  teamId: string,
  userId: string,
  clientId: string
) {
  const map = teamMap(teamId);
  const entry = map.get(userId);
  if (!entry) return;
  entry.clientIds.delete(clientId);
  if (entry.clientIds.size === 0) {
    map.delete(userId);
  }
  broadcastPresence(teamId);
}

export function updateRoute(teamId: string, userId: string, route: string) {
  const entry = teamMap(teamId).get(userId);
  if (!entry || entry.route === route) return;
  entry.route = route;
  broadcastPresence(teamId);
}

export function isOnline(teamId: string, userId: string): boolean {
  return teamMap(teamId).has(userId);
}

/**
 * Full roster of currently-online members. Session membership is resolved by
 * the caller (rooms module) to avoid a circular import.
 */
export function roster(
  teamId: string,
  sessionIdFor: (userId: string) => string | null
): PresenceMember[] {
  return [...teamMap(teamId).entries()].map(([userId, entry]) => ({
    userId,
    name: entry.name,
    email: entry.email,
    online: true,
    route: entry.route,
    sessionId: sessionIdFor(userId),
  }));
}

export function broadcastPresence(teamId: string) {
  // Resolved lazily so presence.ts doesn't import rooms.ts at module level.
  import("./rooms").then(({ sessionIdForUser }) => {
    emit(teamId, "presence:update", {
      members: roster(teamId, (userId) => sessionIdForUser(teamId, userId)),
    });
  });
}
