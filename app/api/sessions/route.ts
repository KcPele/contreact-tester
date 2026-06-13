import { z } from "zod";
import { requireSession } from "@/lib/auth/guards";
import { emit, originFrom } from "@/lib/events";
import { isOnline, broadcastPresence } from "@/lib/live/presence";
import {
  ensureRoom,
  getRoom,
  roomForUser,
  addMember,
  removeMember,
  memberIds,
  memberList,
  createPending,
  takePending,
  type Room,
  type RoomMember,
} from "@/lib/live/rooms";
import { jsonOk, jsonError } from "@/lib/api-helpers";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("invite"), toUserId: z.uuid() }),
  z.object({ action: z.literal("request"), toUserId: z.uuid() }),
  z.object({
    action: z.literal("respond"),
    pendingId: z.uuid(),
    accept: z.boolean(),
  }),
  z.object({ action: z.literal("leave") }),
  z.object({ action: z.literal("kick"), userId: z.uuid() }),
  z.object({
    action: z.literal("event"),
    channel: z.string().min(1),
    data: z.unknown(),
  }),
  z.object({
    action: z.literal("snapshot"),
    toUserId: z.uuid(),
    state: z.unknown(),
  }),
]);

function sessionPayload(room: Room) {
  return { id: room.id, ownerId: room.ownerId, members: memberList(room) };
}

/**
 * Adds a member to a room and notifies everyone. Lifecycle events are emitted
 * WITHOUT an originId so the acting tab also receives them — all clients
 * update through the same event path.
 */
function completeJoin(room: Room, member: RoomMember) {
  addMember(room, member);
  emit(room.teamId, "session:member-joined", {
    member,
    session: sessionPayload(room),
  }, undefined, memberIds(room));
  // Ask the owner's client to send the new member a state snapshot.
  emit(room.teamId, "session:snapshot-request", {
    forUserId: member.userId,
    sessionId: room.id,
  }, undefined, [room.ownerId]);
  broadcastPresence(room.teamId);
}

export async function POST(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const body = actionSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Invalid input", 400);

  const me: RoomMember = {
    userId: session.userId,
    name: session.name,
    email: session.email,
  };
  const { teamId } = session;
  const input = body.data;

  switch (input.action) {
    case "invite": {
      if (input.toUserId === me.userId) {
        return jsonError("You cannot invite yourself.", 400);
      }
      if (!isOnline(teamId, input.toUserId)) {
        return jsonError("That member is not online.", 409);
      }
      const targetRoom = roomForUser(teamId, input.toUserId);
      if (targetRoom) {
        return jsonError("That member is already in a session.", 409);
      }
      const room = ensureRoom(teamId, me);
      const pending = createPending({
        kind: "invite",
        sessionId: room.id,
        from: me,
        to: input.toUserId,
      });
      emit(teamId, "session:invite", {
        pendingId: pending.id,
        sessionId: room.id,
        from: me,
      }, undefined, [input.toUserId]);
      broadcastPresence(teamId);
      return jsonOk({ session: sessionPayload(room) });
    }

    case "request": {
      if (roomForUser(teamId, me.userId)) {
        return jsonError("Leave your current session first.", 409);
      }
      const targetRoom = roomForUser(teamId, input.toUserId);
      if (!targetRoom) {
        return jsonError("That member is not in a session.", 409);
      }
      const pending = createPending({
        kind: "request",
        sessionId: targetRoom.id,
        from: me,
        to: targetRoom.ownerId,
      });
      emit(teamId, "session:join-request", {
        pendingId: pending.id,
        sessionId: targetRoom.id,
        from: me,
      }, undefined, [targetRoom.ownerId]);
      return jsonOk({ requested: true });
    }

    case "respond": {
      const pending = takePending(input.pendingId, me.userId);
      if (!pending) {
        return jsonError("This invite has expired.", 410);
      }
      const room = getRoom(pending.sessionId);
      if (!room) {
        return jsonError("That session has ended.", 410);
      }
      // invite → the responder joins; request → the requester joins.
      const joiner = pending.kind === "invite" ? me : pending.from;
      if (!input.accept) {
        emit(teamId, "session:declined", {
          kind: pending.kind,
          by: { userId: me.userId, name: me.name },
        }, undefined, [pending.from.userId]);
        return jsonOk({ declined: true });
      }
      if (roomForUser(teamId, joiner.userId)) {
        return jsonError("Already in a session.", 409);
      }
      completeJoin(room, joiner);
      return jsonOk({ session: sessionPayload(room) });
    }

    case "leave": {
      const room = roomForUser(teamId, me.userId);
      if (!room) return jsonOk({ left: true });
      const recipients = memberIds(room);
      const ended = removeMember(room, me.userId);
      if (ended) {
        emit(teamId, "session:ended", {
          sessionId: room.id,
          endedBy: { userId: me.userId, name: me.name },
        }, undefined, recipients);
      } else {
        emit(teamId, "session:member-left", {
          userId: me.userId,
          name: me.name,
          session: sessionPayload(room),
        }, undefined, recipients);
      }
      broadcastPresence(teamId);
      return jsonOk({ left: true, ended });
    }

    case "kick": {
      const room = roomForUser(teamId, me.userId);
      if (!room) return jsonError("You are not in a session.", 409);
      if (room.ownerId !== me.userId) {
        return jsonError("Only the session owner can remove members.", 403);
      }
      if (!room.members.has(input.userId)) {
        return jsonError("That member is not in your session.", 404);
      }
      if (input.userId === me.userId) {
        return jsonError("Use leave to end your own session.", 400);
      }
      const recipients = memberIds(room);
      removeMember(room, input.userId);
      emit(teamId, "session:removed", {
        sessionId: room.id,
        by: { userId: me.userId, name: me.name },
      }, undefined, [input.userId]);
      emit(teamId, "session:member-left", {
        userId: input.userId,
        session: sessionPayload(room),
      }, undefined, recipients.filter((id) => id !== input.userId));
      broadcastPresence(teamId);
      return jsonOk({ removed: input.userId });
    }

    case "event": {
      const room = roomForUser(teamId, me.userId);
      if (!room) return jsonError("You are not in a session.", 409);
      // Pure relay — origin tab filtered out, the sender's OTHER tabs and all
      // other members receive it.
      emit(teamId, "session:event", {
        channel: input.channel,
        data: input.data,
        from: me.userId,
      }, originFrom(request), memberIds(room));
      return jsonOk({ relayed: true });
    }

    case "snapshot": {
      const room = roomForUser(teamId, me.userId);
      if (!room) return jsonError("You are not in a session.", 409);
      if (!room.members.has(input.toUserId)) {
        return jsonError("That member is not in your session.", 404);
      }
      emit(teamId, "session:snapshot", {
        state: input.state,
        from: me.userId,
      }, undefined, [input.toUserId]);
      return jsonOk({ sent: true });
    }
  }
}
