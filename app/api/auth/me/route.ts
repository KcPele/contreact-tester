import { requireSession } from "@/lib/auth/guards";
import { jsonOk, jsonError } from "@/lib/api-helpers";

export async function GET() {
  // DB-verified: a removed user or an invalidated token gets a 401 here,
  // which is what flips the client back into guest mode on next load.
  const session = await requireSession();
  if (!session) {
    return jsonError("Not authenticated", 401);
  }
  return jsonOk({
    userId: session.userId,
    teamId: session.teamId,
    email: session.email,
    name: session.name,
    role: session.role,
  });
}
