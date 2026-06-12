import { eq } from "drizzle-orm";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { signJWT } from "@/lib/auth/jwt";
import { COOKIE_NAME, cookieOptions } from "@/lib/auth/session";
import { isRateLimited, rateLimitKey } from "@/lib/auth/rate-limit";
import { jsonError } from "@/lib/api-helpers";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export async function POST(request: Request) {
  if (isRateLimited(rateLimitKey(request, "login"))) {
    return jsonError("Too many attempts — try again later.", 429);
  }

  const body = loginSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Invalid email or password.", 400);

  const user = await db.query.users.findFirst({
    where: eq(users.email, body.data.email),
  });

  if (!user || !(await bcrypt.compare(body.data.password, user.passwordHash))) {
    return jsonError("Invalid email or password.", 401);
  }

  const token = await signJWT({
    userId: user.id,
    teamId: user.teamId,
    email: user.email,
    role: user.role,
    tokenVersion: user.tokenVersion,
  });
  const response = NextResponse.json({
    ok: true,
    data: { userId: user.id, email: user.email, name: user.name, role: user.role },
  });
  response.cookies.set(COOKIE_NAME, token, cookieOptions());
  return response;
}
