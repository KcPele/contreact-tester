import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { endpoints } from "@/lib/db/schema";
import { requireSession } from "@/lib/auth/guards";
import { jsonOk, jsonError } from "@/lib/api-helpers";
import { emit, originFrom } from "@/lib/events";
import {
  endpointExtrasSchema,
  httpMethodSchema,
} from "@/lib/endpoints/validation";
import {
  decodeEndpointHeaders,
  encodeEndpointHeaders,
} from "@/lib/endpoints/persistence";

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  method: httpMethodSchema.optional(),
  url: z.string().min(1).optional(),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.string().nullable().optional(),
  backendId: z.string().nullable().optional(),
}).and(endpointExtrasSchema.partial());

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const { id } = await params;
  const body = updateSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Invalid input", 400);

  const current = await db.query.endpoints.findFirst({
    where: and(eq(endpoints.id, id), eq(endpoints.teamId, session.teamId)),
  });
  if (!current) return jsonError("Endpoint not found", 404);
  const currentExtras = decodeEndpointHeaders(current.headers);
  const {
    pathParams, queryParams, parameterDefinitions, requestContentType,
    requestBodyDefinition, responseDefinitions, importMeta, ...base
  } = body.data;
  const [updated] = await db
    .update(endpoints)
    .set({
      ...base,
      headers: encodeEndpointHeaders({
        headers: body.data.headers ?? currentExtras.headers,
        pathParams: pathParams ?? currentExtras.pathParams,
        queryParams: queryParams ?? currentExtras.queryParams,
        parameterDefinitions: parameterDefinitions ?? currentExtras.parameterDefinitions,
        requestContentType: requestContentType ?? currentExtras.requestContentType,
        requestBodyDefinition: requestBodyDefinition ?? currentExtras.requestBodyDefinition,
        responseDefinitions: responseDefinitions ?? currentExtras.responseDefinitions,
        importMeta: importMeta ?? currentExtras.importMeta,
      }),
    })
    .where(and(eq(endpoints.id, id), eq(endpoints.teamId, session.teamId)))
    .returning();

  if (!updated) return jsonError("Endpoint not found", 404);

  // Client shape: body is always a string so the SSE handler can apply the
  // payload to the endpoints store directly.
  const payload = {
    id: updated.id,
    name: updated.name,
    method: updated.method,
    url: updated.url,
    body: typeof updated.body === "string" ? updated.body : "",
    backendId: updated.backendId ?? undefined,
    ...decodeEndpointHeaders(updated.headers),
  };

  emit(session.teamId, "endpoint:updated", payload, originFrom(request));

  return jsonOk(payload);
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const { id } = await params;
  const [deleted] = await db
    .delete(endpoints)
    .where(and(eq(endpoints.id, id), eq(endpoints.teamId, session.teamId)))
    .returning();

  if (!deleted) return jsonError("Endpoint not found", 404);

  emit(session.teamId, "endpoint:deleted", { id: deleted.id }, originFrom(request));

  return jsonOk({ id: deleted.id });
}
