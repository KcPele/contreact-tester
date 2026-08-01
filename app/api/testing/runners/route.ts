import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { authorize } from "@/lib/auth/authorize";
import { recordAudit } from "@/lib/auth/audit";
import { enqueueJob, readJobs, registerRunner } from "@/lib/runner/job-queue";
import { validateTestingProjectManifest } from "@/lib/testing/project-manifest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Registering runners and queueing work for them.
 *
 * Registration returns the token **once**. Only its hash is stored, so a lost
 * token is replaced rather than recovered — which is the only honest thing a
 * server that cannot read its own secrets can offer.
 */

const registerSchema = z.strictObject({
  action: z.literal("register"),
  name: z.string().trim().min(1).max(120),
});

const enqueueSchema = z.strictObject({
  action: z.literal("enqueue"),
  backendId: z.string().trim().min(1).max(160),
  manifest: z.unknown(),
  suiteId: z.string().trim().min(1).max(160).optional(),
});

export async function GET() {
  const authorized = await authorize("read", "Run");
  if (!authorized.ok) return authorized.response;
  return jsonOk({ jobs: await readJobs({ teamId: authorized.context.session.teamId }) });
}

export async function POST(request: Request) {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return jsonError("Invalid JSON request body", 400);
  }

  const parsed = z.union([registerSchema, enqueueSchema]).safeParse(value);
  if (!parsed.success) return jsonError("Invalid runner request", 400);

  if (parsed.data.action === "register") {
    // Registering a runner mints a credential that can pull work, so it is an
    // admin action rather than an ordinary one.
    const authorized = await authorize("create", "GatePolicy");
    if (!authorized.ok) return authorized.response;
    const { session } = authorized.context;
    const runner = await registerRunner({
      teamId: session.teamId,
      name: parsed.data.name,
      createdBy: session.email,
    });
    await recordAudit(session, {
      action: "create",
      subject: "GatePolicy",
      subjectId: runner.id,
      outcome: "allowed",
      reason: `Registered runner "${parsed.data.name}".`,
    });
    return jsonOk({ id: runner.id, token: runner.token });
  }

  const authorized = await authorize("run", "Run");
  if (!authorized.ok) return authorized.response;
  const { session } = authorized.context;

  const validated = await validateTestingProjectManifest(parsed.data.manifest);
  if (!validated.ok) return jsonError("Invalid project manifest", 400);

  const jobId = await enqueueJob({
    teamId: session.teamId,
    backendId: parsed.data.backendId,
    manifest: validated.manifest,
    ...(parsed.data.suiteId ? { suiteId: parsed.data.suiteId } : {}),
    createdBy: session.email,
  });
  await recordAudit(session, {
    action: "run",
    subject: "Run",
    subjectId: jobId,
    outcome: "allowed",
    reason: "Queued for a self-hosted runner.",
  });
  return jsonOk({ jobId });
}
