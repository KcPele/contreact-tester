import { NextResponse } from "next/server";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requireSession } from "@/lib/auth/guards";
import {
  controlRunRequestSchema,
  executeControlRun,
  MAX_CONTROL_RUN_CHARS,
} from "@/lib/testing/control-run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Control API: trigger a headless run over HTTP.
 *
 * Lets a pipeline integrate without installing the CLI binary. Execution is the
 * same shared engine, and the target base URL and secrets come from the
 * server's own environment — a caller supplies the project, never the
 * credentials.
 */
export async function POST(request: Request) {
  const session = await requireSession();
  if (!session) return jsonError("Not authenticated", 401);

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_CONTROL_RUN_CHARS) {
    return jsonError("Request body is too large", 413);
  }
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return jsonError("Expected an application/json request body", 415);
  }

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_CONTROL_RUN_CHARS) {
      return jsonError("Request body is too large", 413);
    }
    body = JSON.parse(text) as unknown;
  } catch {
    return jsonError("Invalid JSON request body", 400);
  }

  const parsed = controlRunRequestSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid control run request", 400);

  const result = await executeControlRun(parsed.data, process.env, {
    signal: request.signal,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error, details: result.details },
      { status: result.status }
    );
  }

  return jsonOk({
    run: result.run,
    selected: result.selected,
    narrowed: result.narrowed,
    passed: result.run.failed === 0 && result.run.errors === 0,
  });
}
