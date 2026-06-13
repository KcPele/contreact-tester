import { z } from "zod";
import { requireSession } from "@/lib/auth/guards";
import { updateRoute } from "@/lib/live/presence";
import { jsonOk, jsonError } from "@/lib/api-helpers";

const schema = z.object({
  route: z.string().min(1).max(256),
});

/** Page reporting — powers "go to their page" in the members dropdown. */
export async function POST(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const body = schema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Invalid input", 400);

  updateRoute(session.teamId, session.userId, body.data.route);
  return jsonOk({ ok: true });
}
