import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { apiTestRunSchema } from "@/lib/stores/test-runs-schema";
import {
  authenticateRunner,
  claimJob,
  completeJob,
} from "@/lib/runner/job-queue";
import { recordTestRun } from "@/lib/testing/ai/evidence-store";
import type { ApiTestRun } from "@/lib/testing/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The private-network runner's only endpoint.
 *
 * A runner inside a VPC cannot be reached from here, so it polls: `claim` takes
 * the next job, `complete` returns the result. Nothing opens an inbound path
 * into the private side, and the runner authenticates with its own token rather
 * than a user session — it is a machine, not a person.
 *
 * The token identifies a team. Every query is scoped by it, so a runner can
 * only ever see and finish its own team's work.
 */

const MAX_BODY_CHARS = 5_242_880;

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("claim") }),
  z.object({
    action: z.literal("complete"),
    jobId: z.string().min(1).max(200),
    run: z.unknown().optional(),
    error: z.string().max(2_000).optional(),
  }),
]);

function bearer(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header?.toLowerCase().startsWith("bearer ")) return null;
  return header.slice(7).trim() || null;
}

export async function POST(request: Request) {
  const token = bearer(request);
  if (!token) return jsonError("Runner token required", 401);

  const runner = await authenticateRunner(token);
  if (!runner) return jsonError("Unknown runner token", 401);

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_CHARS) {
    return jsonError("Request body is too large", 413);
  }

  let value: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_CHARS) return jsonError("Request body is too large", 413);
    value = JSON.parse(text) as unknown;
  } catch {
    return jsonError("Invalid JSON request body", 400);
  }

  const parsed = bodySchema.safeParse(value);
  if (!parsed.success) return jsonError("Invalid runner request", 400);

  if (parsed.data.action === "claim") {
    const job = await claimJob(runner);
    return jsonOk({ job: job ?? null });
  }

  let run: ApiTestRun | undefined;
  if (parsed.data.run !== undefined) {
    const validated = apiTestRunSchema.safeParse(parsed.data.run);
    if (!validated.success) return jsonError("Invalid run payload", 400);
    run = validated.data as ApiTestRun;
  }

  const finished = await completeJob({
    runner,
    jobId: parsed.data.jobId,
    ...(run ? { run } : {}),
    ...(parsed.data.error ? { error: parsed.data.error } : {}),
  });
  if (!finished) {
    // Either the job belongs to another team, or its lease expired and another
    // runner took it. Both are refusals rather than silent successes.
    return jsonError("That job is not claimed by this runner", 409);
  }

  // Mirrored like any other completed run, so the same reports and AI analysis
  // work whether a run happened here or inside a private network.
  if (run) await recordTestRun({ teamId: runner.teamId, run });

  return jsonOk({ recorded: true });
}
