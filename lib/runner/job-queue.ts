import "server-only";

import { and, desc, eq, isNull, lt, or } from "drizzle-orm";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { runnerJobs, runners } from "@/lib/db/schema";
import type { ApiTestRun } from "@/lib/testing/types";

/**
 * Work for a runner that lives inside a private network.
 *
 * The server cannot reach into a customer's VPC, so the direction is inverted:
 * the runner polls, claims a job, executes it where the API is reachable, and
 * reports back. Nothing here opens an inbound path into the private side.
 *
 * A claim is a **lease, not a lock**. A runner that dies mid-job would
 * otherwise strand that job forever, so an expired claim becomes claimable
 * again and the work is retried rather than lost.
 */

/** How long a claim is honoured before the job is offered to another runner. */
export const CLAIM_LEASE_MS = 10 * 60_000;

export type RunnerJobStatus = "queued" | "running" | "completed" | "failed";

export type RunnerJob = {
  id: string;
  backendId: string;
  status: RunnerJobStatus;
  manifest: unknown;
  suiteId?: string;
  createdAt: string;
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Returned once, at registration. Only the hash is stored. */
export function generateRunnerToken(): string {
  return `ctr_${randomBytes(24).toString("base64url")}`;
}

export async function registerRunner(input: {
  teamId: string;
  name: string;
  createdBy: string;
}): Promise<{ id: string; token: string }> {
  const token = generateRunnerToken();
  const [row] = await db
    .insert(runners)
    .values({
      teamId: input.teamId,
      name: input.name,
      tokenHash: hashToken(token),
      createdBy: input.createdBy,
    })
    .returning({ id: runners.id });
  return { id: row.id, token };
}

export type AuthenticatedRunner = { id: string; teamId: string; name: string };

/**
 * Resolves a runner token to its team.
 *
 * Compared in constant time against the stored hash: a token is a bearer
 * credential, and a naive comparison leaks its prefix to a patient caller.
 */
export async function authenticateRunner(
  token: string
): Promise<AuthenticatedRunner | null> {
  if (!token.startsWith("ctr_")) return null;
  const candidate = hashToken(token);
  const rows = await db.select().from(runners);
  const expected = Buffer.from(candidate, "hex");
  for (const row of rows) {
    const stored = Buffer.from(row.tokenHash, "hex");
    if (stored.length !== expected.length) continue;
    if (!timingSafeEqual(stored, expected)) continue;
    await db
      .update(runners)
      .set({ lastSeenAt: new Date() })
      .where(eq(runners.id, row.id));
    return { id: row.id, teamId: row.teamId, name: row.name };
  }
  return null;
}

export async function enqueueJob(input: {
  teamId: string;
  backendId: string;
  manifest: unknown;
  suiteId?: string;
  createdBy: string;
}): Promise<string> {
  const [row] = await db
    .insert(runnerJobs)
    .values({
      teamId: input.teamId,
      backendId: input.backendId,
      manifest: input.manifest as object,
      suiteId: input.suiteId ?? null,
      createdBy: input.createdBy,
    })
    .returning({ id: runnerJobs.id });
  return row.id;
}

/**
 * Claims the oldest available job for a runner's team.
 *
 * "Available" is queued, or running with an expired lease. The update is
 * conditioned on the row still being claimable, so two runners polling at the
 * same moment cannot both win the same job.
 */
export async function claimJob(
  runner: AuthenticatedRunner,
  now: Date = new Date()
): Promise<RunnerJob | null> {
  const staleBefore = new Date(now.getTime() - CLAIM_LEASE_MS);
  const [candidate] = await db
    .select()
    .from(runnerJobs)
    .where(
      and(
        eq(runnerJobs.teamId, runner.teamId),
        or(
          eq(runnerJobs.status, "queued"),
          and(eq(runnerJobs.status, "running"), lt(runnerJobs.claimedAt, staleBefore)),
          and(eq(runnerJobs.status, "running"), isNull(runnerJobs.claimedAt))
        )
      )
    )
    .orderBy(desc(runnerJobs.createdAt))
    .limit(1);
  if (!candidate) return null;

  const claimed = await db
    .update(runnerJobs)
    .set({ status: "running", claimedBy: runner.id, claimedAt: now })
    .where(and(eq(runnerJobs.id, candidate.id), eq(runnerJobs.status, candidate.status)))
    .returning({ id: runnerJobs.id });
  if (claimed.length === 0) return null;

  return {
    id: candidate.id,
    backendId: candidate.backendId,
    status: "running",
    manifest: candidate.manifest,
    ...(candidate.suiteId ? { suiteId: candidate.suiteId } : {}),
    createdAt: (candidate.createdAt ?? now).toISOString(),
  };
}

export async function completeJob(input: {
  runner: AuthenticatedRunner;
  jobId: string;
  run?: ApiTestRun;
  error?: string;
}): Promise<boolean> {
  const updated = await db
    .update(runnerJobs)
    .set({
      status: input.error ? "failed" : "completed",
      completedAt: new Date(),
      result: (input.run ?? null) as object | null,
      error: input.error ?? null,
    })
    // Scoped to the claiming runner and its team: a token from one team must
    // never be able to write a result onto another team's job.
    .where(
      and(
        eq(runnerJobs.id, input.jobId),
        eq(runnerJobs.teamId, input.runner.teamId),
        eq(runnerJobs.claimedBy, input.runner.id)
      )
    )
    .returning({ id: runnerJobs.id });
  return updated.length > 0;
}

export async function readJobs(input: {
  teamId: string;
  limit?: number;
}): Promise<
  Array<{
    id: string;
    backendId: string;
    status: RunnerJobStatus;
    createdAt: string;
    completedAt?: string;
    error?: string;
    passed?: number;
    total?: number;
  }>
> {
  const rows = await db
    .select()
    .from(runnerJobs)
    .where(eq(runnerJobs.teamId, input.teamId))
    .orderBy(desc(runnerJobs.createdAt))
    .limit(Math.min(input.limit ?? 50, 200));

  return rows.map((row) => {
    const result = row.result as ApiTestRun | null;
    return {
      id: row.id,
      backendId: row.backendId,
      status: row.status as RunnerJobStatus,
      createdAt: (row.createdAt ?? new Date()).toISOString(),
      ...(row.completedAt ? { completedAt: row.completedAt.toISOString() } : {}),
      ...(row.error ? { error: row.error } : {}),
      ...(result ? { passed: result.passed, total: result.total } : {}),
    };
  });
}
