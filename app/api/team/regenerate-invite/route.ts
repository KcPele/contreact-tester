import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import { db } from "@/lib/db";
import { teams } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/guards";
import { jsonOk, jsonError } from "@/lib/api-helpers";

export async function POST() {
  const session = await requireAdmin();
  if (!session) return jsonError("Admin access required", 403);

  const newCode = randomUUID();
  const [updated] = await db
    .update(teams)
    .set({ inviteCode: newCode, updatedAt: new Date() })
    .where(eq(teams.id, session.teamId))
    .returning();

  if (!updated) return jsonError("Team not found", 404);

  return jsonOk({ inviteCode: newCode });
}
