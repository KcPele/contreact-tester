import { randomUUID } from "crypto";

/**
 * In-memory live-session rooms. The server is a pure relay: it tracks who is
 * in which room so events fan out correctly, but never stores session state —
 * every participant's state lives in their own browser.
 */
export type RoomMember = {
  userId: string;
  name: string;
  email: string;
};

export type Room = {
  id: string;
  teamId: string;
  ownerId: string;
  members: Map<string, RoomMember>;
  createdAt: number;
};

export type Pending = {
  id: string;
  kind: "invite" | "request";
  sessionId: string;
  /** invite: inviter; request: requester. */
  from: RoomMember;
  /** invite: invitee userId; request: room owner userId (who must respond). */
  to: string;
  at: number;
};

const PENDING_TTL_MS = 60_000;

const globalForRooms = globalThis as unknown as {
  __ctRooms?: Map<string, Room>;
  __ctRoomPending?: Map<string, Pending>;
};

const rooms = (globalForRooms.__ctRooms ??= new Map());
const pending = (globalForRooms.__ctRoomPending ??= new Map());

function prunePending() {
  const now = Date.now();
  for (const [id, p] of pending) {
    if (now - p.at > PENDING_TTL_MS) pending.delete(id);
  }
}

export function getRoom(sessionId: string): Room | undefined {
  return rooms.get(sessionId);
}

export function roomForUser(teamId: string, userId: string): Room | undefined {
  for (const room of rooms.values()) {
    if (room.teamId === teamId && room.members.has(userId)) return room;
  }
  return undefined;
}

export function sessionIdForUser(teamId: string, userId: string): string | null {
  return roomForUser(teamId, userId)?.id ?? null;
}

/** Returns the user's existing room, or creates one with them as owner. */
export function ensureRoom(teamId: string, owner: RoomMember): Room {
  const existing = roomForUser(teamId, owner.userId);
  if (existing) return existing;
  const room: Room = {
    id: randomUUID(),
    teamId,
    ownerId: owner.userId,
    members: new Map([[owner.userId, owner]]),
    createdAt: Date.now(),
  };
  rooms.set(room.id, room);
  return room;
}

export function addMember(room: Room, member: RoomMember) {
  room.members.set(member.userId, member);
}

/** Removes a member; ends the room when the owner leaves. Returns true if the room ended. */
export function removeMember(room: Room, userId: string): boolean {
  room.members.delete(userId);
  if (userId === room.ownerId || room.members.size === 0) {
    rooms.delete(room.id);
    return true;
  }
  return false;
}

export function memberIds(room: Room): string[] {
  return [...room.members.keys()];
}

export function memberList(room: Room): RoomMember[] {
  return [...room.members.values()];
}

export function createPending(p: Omit<Pending, "id" | "at">): Pending {
  prunePending();
  const entry: Pending = { ...p, id: randomUUID(), at: Date.now() };
  pending.set(entry.id, entry);
  return entry;
}

/** Consumes (deletes) a pending invite/request addressed to `userId`. */
export function takePending(id: string, userId: string): Pending | undefined {
  prunePending();
  const entry = pending.get(id);
  if (!entry || entry.to !== userId) return undefined;
  pending.delete(id);
  return entry;
}
