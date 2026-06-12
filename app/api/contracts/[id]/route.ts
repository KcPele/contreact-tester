import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { contracts } from "@/lib/db/schema";
import { requireSession } from "@/lib/auth/guards";
import { jsonOk, jsonError } from "@/lib/api-helpers";
import { emit, originFrom } from "@/lib/events";

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  address: z.string().min(1).optional(),
  chainId: z.number().int().optional(),
  abi: z.array(z.record(z.string(), z.unknown())).optional(),
});

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const { id } = await params;
  const body = updateSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Invalid input", 400);

  const [updated] = await db
    .update(contracts)
    .set(body.data)
    .where(and(eq(contracts.id, id), eq(contracts.teamId, session.teamId)))
    .returning();

  if (!updated) return jsonError("Contract not found", 404);

  emit(
    session.teamId,
    "contract:updated",
    {
      id: updated.id,
      name: updated.name,
      address: updated.address,
      chainId: updated.chainId,
      abi: updated.abi,
      createdAt: updated.createdAt?.getTime() ?? Date.now(),
    },
    originFrom(request)
  );

  return jsonOk({
    id: updated.id,
    name: updated.name,
    address: updated.address,
    chainId: updated.chainId,
    abi: updated.abi,
    createdAt: updated.createdAt?.getTime() ?? Date.now(),
  });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const { id } = await params;
  const [deleted] = await db
    .delete(contracts)
    .where(and(eq(contracts.id, id), eq(contracts.teamId, session.teamId)))
    .returning();

  if (!deleted) return jsonError("Contract not found", 404);

  emit(session.teamId, "contract:deleted", { id: deleted.id }, originFrom(request));

  return jsonOk({ id: deleted.id });
}
