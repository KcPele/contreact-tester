import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { contracts } from "@/lib/db/schema";
import { requireSession } from "@/lib/auth/guards";
import { jsonOk, jsonError } from "@/lib/api-helpers";
import { emit, originFrom } from "@/lib/events";

const createSchema = z.object({
  // Client-generated id keeps bindings/assignments (keyed by contract id)
  // valid across devices — without it every sync would re-key the contract.
  id: z.uuid().optional(),
  name: z.string().min(1),
  address: z.string().min(1),
  chainId: z.number().int(),
  abi: z.array(z.record(z.string(), z.unknown())),
});

/** Event + response payload — must match the client's SavedContract shape. */
function toClient(row: typeof contracts.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    chainId: row.chainId,
    abi: row.abi,
    createdAt: row.createdAt?.getTime() ?? Date.now(),
  };
}

export async function GET() {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const rows = await db.query.contracts.findMany({
    where: eq(contracts.teamId, session.teamId),
    orderBy: (t, { desc }) => [desc(t.createdAt)],
  });

  return jsonOk(rows.map(toClient));
}

export async function POST(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const body = createSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Invalid input", 400);

  if (body.data.id) {
    const existing = await db.query.contracts.findFirst({
      where: eq(contracts.id, body.data.id),
    });
    if (existing && existing.teamId !== session.teamId) {
      return jsonError("Conflict", 409);
    }
    if (existing) {
      const [updated] = await db
        .update(contracts)
        .set({ ...body.data, teamId: session.teamId })
        .where(eq(contracts.id, body.data.id))
        .returning();
      emit(session.teamId, "contract:updated", toClient(updated), originFrom(request));
      return jsonOk(toClient(updated));
    }
  }

  const [row] = await db
    .insert(contracts)
    .values({ ...body.data, teamId: session.teamId })
    .returning();

  emit(session.teamId, "contract:created", toClient(row), originFrom(request));

  return jsonOk(toClient(row), 201);
}
