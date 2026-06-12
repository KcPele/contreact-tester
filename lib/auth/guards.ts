import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { users, type UserRole } from "@/lib/db/schema";
import { getSession } from "./session";

export type VerifiedSession = {
  userId: string;
  teamId: string;
  email: string;
  /** Current role from the database, not the (up to 7-day-old) JWT claim. */
  role: UserRole;
  name: string;
};

/**
 * Session check that also confirms the user still exists and the token hasn't
 * been invalidated. A stateless JWT alone would keep a removed teammate (or a
 * session predating a password reset) alive for up to 7 days.
 */
export async function requireSession(): Promise<VerifiedSession | null> {
  const session = await getSession();
  if (!session) return null;

  const user = await db.query.users.findFirst({
    where: eq(users.id, session.userId),
  });
  if (!user) return null;
  if (user.tokenVersion !== session.tokenVersion) return null;
  if (user.teamId !== session.teamId) return null;

  return {
    userId: user.id,
    teamId: user.teamId,
    email: user.email,
    role: user.role,
    name: user.name,
  };
}

export async function requireAdmin(): Promise<VerifiedSession | null> {
  const session = await requireSession();
  if (!session || session.role !== "admin") return null;
  return session;
}
