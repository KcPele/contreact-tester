import { NextResponse } from "next/server";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { authorize } from "@/lib/auth/authorize";
import { recordAudit } from "@/lib/auth/audit";
import { defineAbilityFor } from "@/lib/auth/abilities";
import { decideRun, type ProductionApproval } from "@/lib/testing/environment-policy";
import { readProductionApprovals } from "@/lib/testing/approvals-store";
import { resolveRuntimeConfig } from "@/lib/cli/runtime-config";
import {
  controlRunRequestSchema,
  executeControlRun,
  MAX_CONTROL_RUN_CHARS,
} from "@/lib/testing/control-run";
import { validateTestingProjectManifest } from "@/lib/testing/project-manifest";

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
  const authorized = await authorize("run", "Run");
  if (!authorized.ok) return authorized.response;
  const { session } = authorized.context;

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

  // Where the run will actually land is decided before it is sent. A target
  // nothing identifies as non-production needs an approval naming that exact
  // host, because the cost of assuming a stray host is safe is unbounded.
  // An invalid manifest falls through to the executor, which reports the
  // specific validation errors. Duplicating that here would turn a detailed
  // rejection into a bare 400.
  const validation = await validateTestingProjectManifest(parsed.data.manifest);
  const runtime = validation.ok
    ? resolveRuntimeConfig(
        { baseUrlReference: validation.manifest.backend.baseUrlReference, secretAliases: [] },
        process.env
      )
    : undefined;
  if (validation.ok && runtime?.baseUrl) {
    const approvals: ProductionApproval[] = await readProductionApprovals(session.teamId);
    const decision = decideRun({
      baseUrl: runtime.baseUrl,
      approvals,
      backendId: validation.manifest.backend.id,
      now: new Date(),
      canApprove: defineAbilityFor({ role: session.role }).can("approve-production", "Run"),
    });
    if (!decision.allowed) {
      await recordAudit(session, {
        action: "run",
        subject: "Run",
        subjectId: validation.manifest.backend.id,
        outcome: "denied",
        reason: decision.reason,
        detail: { baseUrl: runtime.baseUrl },
      });
      return NextResponse.json(
        { ok: false, error: decision.reason, requiresApproval: true },
        { status: 403 }
      );
    }
    await recordAudit(session, {
      action: "run",
      subject: "Run",
      subjectId: validation.manifest.backend.id,
      outcome: "allowed",
      reason: decision.reason,
    });
  }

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
