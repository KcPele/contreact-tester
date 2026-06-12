import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { workspace } from "@/lib/db/schema";
import { requireSession } from "@/lib/auth/guards";
import { jsonOk, jsonError } from "@/lib/api-helpers";
import { emit, originFrom } from "@/lib/events";

const patchSchema = z.object({
  authProfiles: z.unknown().optional(),
  bindings: z.unknown().optional(),
  arrayCounts: z.unknown().optional(),
  settings: z.unknown().optional(),
  panels: z.unknown().optional(),
});

export async function GET() {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const row = await db.query.workspace.findFirst({
    where: eq(workspace.teamId, session.teamId),
  });

  if (!row) {
    return jsonOk({
      authProfiles: null,
      bindings: {},
      arrayCounts: {},
      settings: {},
      panels: {},
    });
  }

  return jsonOk({
    authProfiles: row.authProfiles ?? null,
    bindings: row.bindings ?? {},
    arrayCounts: row.arrayCounts ?? {},
    settings: row.settings ?? {},
    panels: row.panels ?? {},
  });
}

export async function PATCH(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const body = patchSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Invalid input", 400);

  const existing = await db.query.workspace.findFirst({
    where: eq(workspace.teamId, session.teamId),
  });

  if (!existing) {
    const [created] = await db
      .insert(workspace)
      .values({ teamId: session.teamId, ...body.data })
      .returning();
    emit(
      session.teamId,
      "workspace:updated",
      {
        authProfiles: created.authProfiles ?? null,
        bindings: created.bindings ?? {},
        arrayCounts: created.arrayCounts ?? {},
        settings: created.settings ?? {},
        panels: created.panels ?? {},
      },
      originFrom(request)
    );
    return jsonOk(created);
  }

  const [updated] = await db
    .update(workspace)
    .set({ ...body.data, updatedAt: new Date() })
    .where(eq(workspace.teamId, session.teamId))
    .returning();

  emit(
    session.teamId,
    "workspace:updated",
    {
      authProfiles: updated.authProfiles ?? null,
      bindings: updated.bindings ?? {},
      arrayCounts: updated.arrayCounts ?? {},
      settings: updated.settings ?? {},
      panels: updated.panels ?? {},
    },
    originFrom(request)
  );

  return jsonOk(updated);
}
