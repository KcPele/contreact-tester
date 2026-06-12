import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { requireSession } from "@/lib/auth/guards";
import { jsonOk, jsonError } from "@/lib/api-helpers";

export async function GET() {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const rows = await db.query.users.findMany({
    where: eq(users.teamId, session.teamId),
    orderBy: (u, { asc }) => [asc(u.createdAt)],
  });

  return jsonOk(
    rows.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      createdAt: u.createdAt?.getTime() ?? Date.now(),
    }))
  );
}
