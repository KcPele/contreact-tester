import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { teams } from "@/lib/db/schema";
import { requireSession } from "@/lib/auth/guards";
import { jsonOk, jsonError } from "@/lib/api-helpers";

export async function GET() {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const team = await db.query.teams.findFirst({
    where: eq(teams.id, session.teamId),
  });
  if (!team) return jsonError("Team not found", 404);

  return jsonOk({
    id: team.id,
    name: team.name,
    inviteCode: team.inviteCode,
  });
}
