import { eq, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { requireSession } from "@/lib/auth/guards";
import { signJWT } from "@/lib/auth/jwt";
import { COOKIE_NAME, cookieOptions } from "@/lib/auth/session";
import { jsonError } from "@/lib/api-helpers";

const schema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

export async function PUT(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const body = schema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Invalid input", 400);

  const user = await db.query.users.findFirst({
    where: eq(users.id, session.userId),
  });
  if (!user) return jsonError("User not found", 404);

  const valid = await bcrypt.compare(body.data.currentPassword, user.passwordHash);
  if (!valid) return jsonError("Current password is incorrect", 401);

  const passwordHash = await bcrypt.hash(body.data.newPassword, 12);
  // Bump tokenVersion to invalidate every other session, then reissue this
  // session's cookie so the user changing their password stays signed in.
  const [updated] = await db
    .update(users)
    .set({
      passwordHash,
      tokenVersion: sql`${users.tokenVersion} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(users.id, session.userId))
    .returning();

  const token = await signJWT({
    userId: updated.id,
    teamId: updated.teamId,
    email: updated.email,
    role: updated.role,
    tokenVersion: updated.tokenVersion,
  });
  const response = NextResponse.json({
    ok: true,
    data: { message: "Password updated" },
  });
  response.cookies.set(COOKIE_NAME, token, cookieOptions());
  return response;
}
