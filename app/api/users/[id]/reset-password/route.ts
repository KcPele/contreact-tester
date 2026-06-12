import { eq, and, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/guards";
import { jsonOk, jsonError } from "@/lib/api-helpers";

const schema = z.object({
  newPassword: z.string().min(8).max(128),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireAdmin();
  if (!session) return jsonError("Admin access required", 403);

  const { id } = await params;
  const body = schema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Invalid input", 400);

  const passwordHash = await bcrypt.hash(body.data.newPassword, 12);
  // Bumping tokenVersion kills the user's existing sessions — whoever held
  // the old password can't keep using a still-valid JWT.
  const [updated] = await db
    .update(users)
    .set({
      passwordHash,
      tokenVersion: sql`${users.tokenVersion} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(users.id, id), eq(users.teamId, session.teamId)))
    .returning();

  if (!updated) return jsonError("User not found", 404);

  return jsonOk({ id: updated.id, email: updated.email });
}
