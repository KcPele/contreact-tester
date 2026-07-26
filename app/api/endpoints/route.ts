import { eq } from "drizzle-orm";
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

const createSchema = z.object({
  // Client-generated id keeps body bindings (keyed by endpoint id) valid.
  id: z.uuid().optional(),
  name: z.string().min(1),
  method: httpMethodSchema.default("GET"),
  url: z.string().min(1),
  // Raw JSON template text — may contain {{placeholders}}, stored verbatim.
  body: z.string().nullable().optional(),
  backendId: z.string().nullable().optional(),
}).and(endpointExtrasSchema);

/** Client shape: body is always a string, backendId optional. */
function toClient(row: typeof endpoints.$inferSelect) {
  const extras = decodeEndpointHeaders(row.headers);
  return {
    id: row.id,
    name: row.name,
    method: row.method,
    url: row.url,
    body: typeof row.body === "string" ? row.body : "",
    backendId: row.backendId ?? undefined,
    ...extras,
  };
}

export async function GET() {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const rows = await db.query.endpoints.findMany({
    where: eq(endpoints.teamId, session.teamId),
    orderBy: (t, { asc }) => [asc(t.createdAt)],
  });

  return jsonOk(rows.map(toClient));
}

export async function POST(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const body = createSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Invalid input", 400);

  if (body.data.id) {
    const existing = await db.query.endpoints.findFirst({
      where: eq(endpoints.id, body.data.id),
    });
    if (existing && existing.teamId !== session.teamId) {
      return jsonError("Conflict", 409);
    }
    if (existing) {
      const {
        pathParams, queryParams, parameterDefinitions, requestContentType,
        requestBodyDefinition, responseDefinitions, importMeta, ...base
      } = body.data;
      const [updated] = await db
        .update(endpoints)
        .set({
          ...base,
          headers: encodeEndpointHeaders({
            headers: body.data.headers,
            pathParams,
            queryParams,
            parameterDefinitions,
            requestContentType,
            requestBodyDefinition,
            responseDefinitions,
            importMeta,
          }),
          teamId: session.teamId,
        })
        .where(eq(endpoints.id, body.data.id))
        .returning();
      emit(session.teamId, "endpoint:updated", toClient(updated), originFrom(request));
      return jsonOk(toClient(updated));
    }
  }

  const {
    pathParams, queryParams, parameterDefinitions, requestContentType,
    requestBodyDefinition, responseDefinitions, importMeta, ...base
  } = body.data;
  const [row] = await db
    .insert(endpoints)
    .values({
      ...base,
      headers: encodeEndpointHeaders({
        headers: body.data.headers,
        pathParams,
        queryParams,
        parameterDefinitions,
        requestContentType,
        requestBodyDefinition,
        responseDefinitions,
        importMeta,
      }),
      teamId: session.teamId,
    })
    .returning();

  // Event payload uses the client shape (body coerced to string) so the SSE
  // handler can drop it straight into the endpoints store.
  emit(session.teamId, "endpoint:created", toClient(row), originFrom(request));

  return jsonOk(toClient(row), 201);
}
