import { eq } from "drizzle-orm";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { teams, users, workspace } from "@/lib/db/schema";
import { signJWT } from "@/lib/auth/jwt";
import { COOKIE_NAME, cookieOptions } from "@/lib/auth/session";
import { isRateLimited, rateLimitKey } from "@/lib/auth/rate-limit";
import { jsonError } from "@/lib/api-helpers";
import { emit } from "@/lib/events";

const signupSchema = z.object({
  name: z.string().trim().min(1).max(64),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(128),
  teamName: z.string().trim().max(64).optional(),
  inviteCode: z.string().trim().min(1),
});

export async function POST(request: Request) {
  if (isRateLimited(rateLimitKey(request, "signup"))) {
    return jsonError("Too many attempts — try again later.", 429);
  }

  const body = signupSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return jsonError(
      body.error.issues[0]?.message ??
        "Invalid input — password must be at least 8 characters.",
      400
    );
  }

  const { name, email, password, teamName, inviteCode } = body.data;

  const existingUser = await db.query.users.findFirst({
    where: eq(users.email, email),
  });
  if (existingUser) {
    return jsonError("An account with this email already exists.", 409);
  }

  const envInviteCode = process.env.INVITE_CODE;

  let teamId: string;
  let role: "admin" | "member";

  if (envInviteCode && inviteCode === envInviteCode) {
    // Bootstrap code from the environment creates a fresh team; its creator
    // is the admin. Members join with the team's own invite code below.
    if (!teamName) {
      return jsonError("Team name is required when creating a new team.", 400);
    }
    const [team] = await db
      .insert(teams)
      .values({ name: teamName, inviteCode: randomUUID() })
      .returning();
    teamId = team.id;
    role = "admin";
    await db.insert(workspace).values({ teamId }).onConflictDoNothing();
  } else {
    const team = await db.query.teams.findFirst({
      where: eq(teams.inviteCode, inviteCode),
    });
    if (!team) {
      return jsonError("Invalid invite code.", 403);
    }
    teamId = team.id;
    role = "member";
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const [user] = await db
    .insert(users)
    .values({ email, passwordHash, name, role, teamId })
    .returning();

  if (role === "member") {
    emit(teamId, "user:joined", { id: user.id, name: user.name, email: user.email });
  }

  const token = await signJWT({
    userId: user.id,
    teamId,
    email: user.email,
    role,
    tokenVersion: user.tokenVersion,
  });
  const response = NextResponse.json({
    ok: true,
    data: { userId: user.id, email: user.email, name: user.name, role },
  });
  response.cookies.set(COOKIE_NAME, token, cookieOptions());
  return response;
}
