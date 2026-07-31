import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { testRuns, testingProjects } from "@/lib/db/schema";
import { apiTestRunSchema } from "@/lib/stores/test-runs-schema";
import type { TestingProjectManifest } from "@/lib/testing/project-manifest";
import { validateTestingProjectManifestSync } from "@/lib/testing/project-manifest/validation";
import type { ApiTestRun } from "@/lib/testing/types";
import type { CoverageAnalysisSnapshot } from "./analysis-service";
import { operationsFromProject } from "./project-operations";

/**
 * Team-scoped evidence for AI analysis.
 *
 * The loaders take `teamId` from the verified session and never from the
 * request body, and every query filters on it. That is the whole point of the
 * design: if the caller supplied the evidence, it could ask the model about
 * anything it liked, and "team-scoped" would be a comment rather than a
 * control.
 *
 * Ambiguity fails closed — a missing row returns null, and the caller rejects.
 */

/** Runs retained per backend. Analysis needs the recent ones, not all of them. */
export const RETAINED_RUNS_PER_BACKEND = 50;

export async function recordTestRun(input: {
  teamId: string;
  run: ApiTestRun;
}): Promise<void> {
  const { run, teamId } = input;
  await db
    .insert(testRuns)
    .values({
      teamId,
      runId: run.id,
      backendId: run.backendId,
      name: run.name,
      status: run.status,
      startedAt: run.startedAt,
      completedAt: run.completedAt ?? null,
      durationMs: run.durationMs ?? null,
      total: run.total,
      passed: run.passed,
      failed: run.failed,
      errors: run.errors,
      skipped: run.skipped,
      run,
    })
    .onConflictDoUpdate({
      target: [testRuns.teamId, testRuns.runId],
      set: {
        status: run.status,
        completedAt: run.completedAt ?? null,
        durationMs: run.durationMs ?? null,
        total: run.total,
        passed: run.passed,
        failed: run.failed,
        errors: run.errors,
        skipped: run.skipped,
        run,
      },
    });
  await pruneTestRuns({ teamId, backendId: run.backendId });
}

/** Keeps the newest runs per backend so a busy backend cannot flush a quiet one. */
async function pruneTestRuns(input: {
  teamId: string;
  backendId: string;
}): Promise<void> {
  const rows = await db
    .select({ id: testRuns.id })
    .from(testRuns)
    .where(and(eq(testRuns.teamId, input.teamId), eq(testRuns.backendId, input.backendId)))
    .orderBy(desc(testRuns.startedAt))
    .offset(RETAINED_RUNS_PER_BACKEND);
  if (rows.length === 0) return;
  await db.delete(testRuns).where(
    inArray(
      testRuns.id,
      rows.map((row) => row.id)
    )
  );
}

export async function loadTeamRun(input: {
  teamId: string;
  backendId: string;
  runId: string;
}): Promise<Readonly<{ teamId: string; run: ApiTestRun }> | null> {
  const [row] = await db
    .select()
    .from(testRuns)
    .where(
      and(
        eq(testRuns.teamId, input.teamId),
        eq(testRuns.backendId, input.backendId),
        eq(testRuns.runId, input.runId)
      )
    )
    .limit(1);
  if (!row) return null;
  // Stored JSON is re-validated on the way out. A row written by an older
  // build must not reach a prompt as an unchecked shape.
  const parsed = apiTestRunSchema.safeParse(row.run);
  if (!parsed.success) return null;
  return { teamId: row.teamId, run: parsed.data as ApiTestRun };
}

export async function recordTestingProject(input: {
  teamId: string;
  backendId: string;
  manifest: TestingProjectManifest;
}): Promise<void> {
  await db
    .insert(testingProjects)
    .values({
      teamId: input.teamId,
      backendId: input.backendId,
      contentDigest: input.manifest.contentDigest,
      manifest: input.manifest,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [testingProjects.teamId, testingProjects.backendId],
      set: {
        contentDigest: input.manifest.contentDigest,
        manifest: input.manifest,
        updatedAt: new Date(),
      },
    });
}

/** Recent runs, newest first, for the agent's citation scope. */
export async function loadTeamRuns(input: {
  teamId: string;
  backendId: string;
  limit: number;
}): Promise<ApiTestRun[]> {
  const rows = await db
    .select()
    .from(testRuns)
    .where(and(eq(testRuns.teamId, input.teamId), eq(testRuns.backendId, input.backendId)))
    .orderBy(desc(testRuns.startedAt))
    .limit(Math.min(input.limit, RETAINED_RUNS_PER_BACKEND));
  return rows.flatMap((row) => {
    const parsed = apiTestRunSchema.safeParse(row.run);
    return parsed.success ? [parsed.data as ApiTestRun] : [];
  });
}

/** The stored project itself, for scope and tool answers. */
export async function loadTeamProjectManifest(input: {
  teamId: string;
  backendId: string;
}): Promise<TestingProjectManifest | null> {
  const [row] = await db
    .select()
    .from(testingProjects)
    .where(
      and(
        eq(testingProjects.teamId, input.teamId),
        eq(testingProjects.backendId, input.backendId)
      )
    )
    .limit(1);
  if (!row) return null;
  const validated = validateTestingProjectManifestSync(row.manifest);
  return validated.ok ? validated.manifest : null;
}

export async function loadTeamCoverageSnapshot(input: {
  teamId: string;
  backendId: string;
}): Promise<CoverageAnalysisSnapshot | null> {
  const [row] = await db
    .select()
    .from(testingProjects)
    .where(
      and(
        eq(testingProjects.teamId, input.teamId),
        eq(testingProjects.backendId, input.backendId)
      )
    )
    .limit(1);
  if (!row) return null;
  return operationsFromProject({
    teamId: row.teamId,
    backendId: row.backendId,
    manifest: row.manifest,
  });
}
