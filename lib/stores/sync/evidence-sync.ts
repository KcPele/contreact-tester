import { isLoggedIn } from "./is-logged-in";
import { syncHeaders } from "./client-id";
import type { TestingProjectManifest } from "@/lib/testing/project-manifest";
import type { ApiTestRun } from "@/lib/testing/types";

/**
 * Mirrors evidence to the server so AI analysis has something to load.
 *
 * Failures are swallowed on purpose. Evidence sync is a convenience for the
 * AI features, never a precondition for testing: a run that finished must not
 * be reported as failed because a mirror write did not land.
 */

async function push(body: unknown): Promise<boolean> {
  if (!isLoggedIn()) return false;
  try {
    const response = await fetch("/api/testing/evidence", {
      method: "POST",
      headers: syncHeaders(),
      body: JSON.stringify(body),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Only completed runs are evidence; the server enforces this as well. */
export async function mirrorTestRun(run: ApiTestRun): Promise<boolean> {
  if (run.status !== "passed" && run.status !== "failed") return false;
  return push({ kind: "run", run });
}

export async function mirrorTestingProject(
  backendId: string,
  manifest: TestingProjectManifest
): Promise<boolean> {
  return push({ kind: "project", backendId, manifest });
}
