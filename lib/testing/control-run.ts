import "server-only";

import { z } from "zod";
import { applyShard, selectAffected } from "@/lib/cli/selection";
import { resolveRuntimeConfig, type CliEnvironment } from "@/lib/cli/runtime-config";
import { runProject, selectCases } from "@/lib/cli/run-project";
import { validateTestingProjectManifest } from "@/lib/testing/project-manifest";
import type { ApiTestRun } from "@/lib/testing/types";

/**
 * Server-side execution for the control API.
 *
 * Reuses the headless path exactly — same selection, same executor, same
 * engine — so a run triggered over HTTP cannot diverge from one triggered by
 * the CLI. Only the transport differs.
 *
 * Runs are synchronous and bounded. There is no job store or queue yet, so a
 * caller waits for the result; scheduled and long-running executions arrive
 * with the Phase 9 operations work.
 */

export const MAX_CONTROL_RUN_CHARS = 2_000_000;

export const controlRunRequestSchema = z.strictObject({
  manifest: z.unknown(),
  suiteId: z.string().trim().min(1).max(128).optional(),
  environment: z.string().trim().min(1).max(128).optional(),
  changedPaths: z.array(z.string().trim().min(1).max(512)).max(500).optional(),
  shard: z.strictObject({
    index: z.number().int().min(1).max(64),
    total: z.number().int().min(1).max(64),
  }).refine((value) => value.index <= value.total, {
    message: "Shard index must not exceed the shard count.",
  }).optional(),
  stopOnFailure: z.boolean().default(true),
  timeoutMs: z.number().int().min(1_000).max(600_000).default(30_000),
});

export type ControlRunRequest = z.infer<typeof controlRunRequestSchema>;

export type ControlRunResult =
  | { ok: true; run: ApiTestRun; selected: number; narrowed: boolean }
  | { ok: false; status: number; error: string; details?: string[] };

export async function executeControlRun(
  request: ControlRunRequest,
  environment: CliEnvironment,
  options: { signal?: AbortSignal } = {}
): Promise<ControlRunResult> {
  const validation = await validateTestingProjectManifest(request.manifest);
  if (!validation.ok) {
    return {
      ok: false,
      status: 400,
      error: "Project manifest failed validation.",
      details: validation.errors.map((issue) => `${issue.path}: ${issue.message}`),
    };
  }
  const content = validation.manifest;

  const runtime = resolveRuntimeConfig(
    {
      baseUrlReference: content.backend.baseUrlReference,
      secretAliases: content.environments.flatMap((entry) =>
        request.environment === undefined || entry.name === request.environment
          ? entry.secretReferences.map((reference) => reference.name)
          : []
      ),
    },
    environment
  );
  if (runtime.errors.length > 0) {
    // Names of missing variables only — never their values.
    return {
      ok: false,
      status: 503,
      error: "The server is missing runtime configuration for this project.",
      details: runtime.errors.map((issue) => `${issue.variable} ${issue.reason}`),
    };
  }

  const selection = selectCases(content, {
    suiteId: request.suiteId,
    stopOnFailure: request.stopOnFailure,
  });
  if (!selection.ok) {
    return { ok: false, status: 400, error: selection.message };
  }

  let cases = selection.cases;
  let narrowed = false;
  if (request.changedPaths) {
    const affected = selectAffected(content, cases, request.changedPaths);
    cases = affected.cases;
    narrowed = affected.narrowed;
  }
  if (request.shard) cases = applyShard(cases, request.shard);

  if (cases.length === 0) {
    return { ok: false, status: 422, error: "No enabled test cases matched the selection." };
  }

  const run = await runProject({
    content,
    cases,
    baseUrl: runtime.baseUrl,
    secretValues: Object.values(runtime.secrets),
    name: selection.suiteName ?? `${content.backend.name} — control run`,
    suiteId: request.suiteId,
    stopOnFailure: selection.stopOnFailure,
    timeoutMs: request.timeoutMs,
    signal: options.signal,
  });

  return { ok: true, run, selected: cases.length, narrowed };
}
