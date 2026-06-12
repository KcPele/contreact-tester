import { eq, desc } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { activityLog } from "@/lib/db/schema";
import { requireSession } from "@/lib/auth/guards";
import { jsonOk, jsonError } from "@/lib/api-helpers";
import { emit, originFrom } from "@/lib/events";

const createSchema = z.object({
  kind: z.string(),
  label: z.string(),
  detail: z.unknown().optional(),
  ok: z.boolean().optional(),
  durationMs: z.number().int().optional(),
});

export async function GET() {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const rows = await db.query.activityLog.findMany({
    where: eq(activityLog.teamId, session.teamId),
    orderBy: [desc(activityLog.createdAt)],
    limit: 300,
  });

  return jsonOk(
    rows.map((r) => ({
      id: r.id,
      at: r.createdAt?.getTime() ?? Date.now(),
      kind: r.kind,
      label: r.label,
      detail: r.detail,
      ok: r.ok ?? true,
      durationMs: r.durationMs ?? undefined,
      actorName: r.actorName,
      actorEmail: r.actorEmail,
    }))
  );
}

export async function POST(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const body = createSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Invalid input", 400);

  const [row] = await db
    .insert(activityLog)
    .values({
      ...body.data,
      teamId: session.teamId,
      actorName: session.name,
      actorEmail: session.email,
    })
    .returning();

  emit(
    session.teamId,
    "activity:added",
    {
      id: row.id,
      at: row.createdAt?.getTime() ?? Date.now(),
      kind: row.kind,
      label: row.label,
      detail: row.detail,
      ok: row.ok ?? true,
      durationMs: row.durationMs ?? undefined,
      actorName: row.actorName,
      actorEmail: row.actorEmail,
    },
    originFrom(request)
  );

  return jsonOk({
    id: row.id,
    at: row.createdAt?.getTime() ?? Date.now(),
    kind: row.kind,
    label: row.label,
    detail: row.detail,
    ok: row.ok ?? true,
    durationMs: row.durationMs ?? undefined,
    actorEmail: row.actorEmail,
  }, 201);
}
