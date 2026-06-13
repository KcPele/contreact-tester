import { randomUUID } from "crypto";
import { requireSession } from "@/lib/auth/guards";
import { subscribe } from "@/lib/events";
import {
  registerConnection,
  unregisterConnection,
  roster,
} from "@/lib/live/presence";
import { roomForUser, sessionIdForUser, memberList } from "@/lib/live/rooms";
import { jsonError } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  // EventSource can't set headers, so the per-tab client id arrives as a
  // query param — messages originating from that tab are not echoed back.
  // Presence needs an id per connection, so fall back to a random one.
  const clientId =
    new URL(request.url).searchParams.get("client") ?? randomUUID();

  const { teamId, userId } = session;

  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();
      let cleanedUp = false;
      let unsubscribe = () => {};
      const heartbeat = setInterval(() => {
        send(`: heartbeat\n\n`);
      }, 30_000);

      function cleanup() {
        if (cleanedUp) return;
        cleanedUp = true;
        unsubscribe();
        clearInterval(heartbeat);
        unregisterConnection(teamId, userId, clientId);
        try {
          controller.close();
        } catch {
          // already closed
        }
      }

      function send(chunk: string): boolean {
        try {
          controller.enqueue(encoder.encode(chunk));
          return true;
        } catch {
          // Client went away without an abort — tear everything down so the
          // hub listener, heartbeat, and presence entry don't leak.
          cleanup();
          return false;
        }
      }

      // Hello carries the initial roster and current session so the client
      // doesn't need a separate bootstrap fetch.
      const myRoom = roomForUser(teamId, userId);
      send(
        `data: ${JSON.stringify({
          event: "connected",
          data: {
            userId,
            members: roster(teamId, (id) => sessionIdForUser(teamId, id)),
            session: myRoom
              ? {
                  id: myRoom.id,
                  ownerId: myRoom.ownerId,
                  members: memberList(myRoom),
                }
              : null,
          },
          timestamp: Date.now(),
        })}\n\n`
      );

      unsubscribe = subscribe(teamId, (msg) => {
        if (clientId && msg.originId && msg.originId === clientId) return;
        if (msg.recipients && !msg.recipients.includes(userId)) return;
        send(`data: ${JSON.stringify(msg)}\n\n`);
      });

      // Register AFTER subscribing so this tab also receives the
      // presence:update its own arrival triggers.
      registerConnection(
        teamId,
        { userId, name: session.name, email: session.email },
        clientId
      );

      request.signal.addEventListener("abort", cleanup);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      // Disable proxy buffering (nginx) — otherwise events arrive in bursts.
      "X-Accel-Buffering": "no",
    },
  });
}
