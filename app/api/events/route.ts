import { requireSession } from "@/lib/auth/guards";
import { subscribe } from "@/lib/events";
import { jsonError } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  // EventSource can't set headers, so the per-tab client id arrives as a
  // query param — messages originating from that tab are not echoed back.
  const clientId = new URL(request.url).searchParams.get("client");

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
          // hub listener and heartbeat don't leak.
          cleanup();
          return false;
        }
      }

      send(
        `data: ${JSON.stringify({ event: "connected", data: { userId: session.userId }, timestamp: Date.now() })}\n\n`
      );

      unsubscribe = subscribe(session.teamId, (msg) => {
        if (clientId && msg.originId && msg.originId === clientId) return;
        send(`data: ${JSON.stringify(msg)}\n\n`);
      });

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
