import { eq, and, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/guards";
import { jsonOk, jsonError } from "@/lib/api-helpers";
import { emit, originFrom } from "@/lib/events";

const roleSchema = z.object({
  role: z.enum(["admin", "member"]),
});

/** Admin-only role change, with last-admin protection. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireAdmin();
  if (!session) return jsonError("Admin access required", 403);

  const { id } = await params;
  const body = roleSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Invalid input", 400);

  if (body.data.role === "member") {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(and(eq(users.teamId, session.teamId), eq(users.role, "admin")));
    const target = await db.query.users.findFirst({
      where: and(eq(users.id, id), eq(users.teamId, session.teamId)),
    });
    if (target?.role === "admin" && count <= 1) {
      return jsonError("A team needs at least one admin.", 400);
    }
  }

  const [updated] = await db
    .update(users)
    .set({ role: body.data.role, updatedAt: new Date() })
    .where(and(eq(users.id, id), eq(users.teamId, session.teamId)))
    .returning();

  if (!updated) return jsonError("User not found", 404);

  return jsonOk({ id: updated.id, role: updated.role });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireAdmin();
  if (!session) return jsonError("Admin access required", 403);

  const { id } = await params;

  if (id === session.userId) {
    return jsonError("Cannot delete your own account", 400);
  }

  const [deleted] = await db
    .delete(users)
    .where(and(eq(users.id, id), eq(users.teamId, session.teamId)))
    .returning();

  if (!deleted) return jsonError("User not found", 404);

  emit(
    session.teamId,
    "user:removed",
    { id: deleted.id, name: deleted.name },
    originFrom(request)
  );

  return jsonOk({ id: deleted.id });
}
