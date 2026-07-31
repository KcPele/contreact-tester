import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requireSession } from "@/lib/auth/guards";
import { apiTestRunSchema } from "@/lib/stores/test-runs-schema";
import { validateTestingProjectManifest } from "@/lib/testing/project-manifest";
import {
  recordTestRun,
  recordTestingProject,
} from "@/lib/testing/ai/evidence-store";
import type { ApiTestRun } from "@/lib/testing/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The evidence mirror AI analysis reads from.
 *
 * Authoring stays in the browser; this stores just enough for a server-side
 * loader to exist. That indirection is the control: if analysis read evidence
 * the caller supplied in the same request, "team-scoped" would be a comment
 * rather than something enforced.
 *
 * Both payloads are re-validated here even though the client validated them.
 * A request is not trusted because it came from our own UI.
 */

const MAX_EVIDENCE_CHARS = 5_242_880;

const bodySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("run"), run: z.unknown() }),
  z.object({ kind: z.literal("project"), backendId: z.string().min(1).max(160), manifest: z.unknown() }),
]);

export async function POST(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_EVIDENCE_CHARS) {
    return jsonError("Request body is too large", 413);
  }
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return jsonError("Expected an application/json request body", 415);
  }

  let value: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_EVIDENCE_CHARS) return jsonError("Request body is too large", 413);
    value = JSON.parse(text) as unknown;
  } catch {
    return jsonError("Invalid JSON request body", 400);
  }

  const parsed = bodySchema.safeParse(value);
  if (!parsed.success) return jsonError("Invalid evidence payload", 400);

  if (parsed.data.kind === "run") {
    const run = apiTestRunSchema.safeParse(parsed.data.run);
    if (!run.success) return jsonError("Invalid run payload", 400);
    // Only finished runs are evidence. A queued or running row would let
    // analysis explain a failure that has not happened yet.
    if (run.data.status !== "passed" && run.data.status !== "failed") {
      return jsonOk({ stored: false, reason: "Run is not complete" });
    }
    await recordTestRun({ teamId: session.teamId, run: run.data as ApiTestRun });
    return jsonOk({ stored: true });
  }

  const manifest = await validateTestingProjectManifest(parsed.data.manifest);
  if (!manifest.ok) return jsonError("Invalid project manifest", 400);
  if (manifest.manifest.backend.id !== parsed.data.backendId) {
    return jsonError("Manifest belongs to a different backend", 400);
  }
  await recordTestingProject({
    teamId: session.teamId,
    backendId: parsed.data.backendId,
    manifest: manifest.manifest,
  });
  return jsonOk({ stored: true, contentDigest: manifest.manifest.contentDigest });
}
