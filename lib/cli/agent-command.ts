import { z } from "zod";
import { validateTestingProjectManifest } from "@/lib/testing/project-manifest";
import { resolveRuntimeConfig, type CliEnvironment } from "./runtime-config";
import { runProject, selectCases } from "./run-project";

/**
 * The self-hosted runner loop.
 *
 * Runs where the API is reachable — inside a VPC, behind a VPN, on a laptop —
 * and polls the control plane for work. Nothing listens: there is no inbound
 * port to open and no firewall exception to argue for, which is usually the
 * whole reason a private-network runner is wanted.
 *
 * The base URL and secrets come from **this machine's** environment. The job
 * carries a project, never a target, so the control plane never learns the
 * private address it is being tested against.
 */

const jobSchema = z.object({
  id: z.string(),
  backendId: z.string(),
  manifest: z.unknown(),
  suiteId: z.string().optional(),
});

const claimResponseSchema = z.object({
  ok: z.literal(true),
  data: z.object({ job: jobSchema.nullable() }),
});

export type AgentOptions = {
  serverUrl: string;
  token: string;
  environment: CliEnvironment;
  pollIntervalMs?: number;
  /** Stop after this many polls. Absent runs until interrupted. */
  maxPolls?: number;
  timeoutMs: number;
  fetchImplementation?: typeof fetch;
  signal?: AbortSignal;
};

export type AgentIo = {
  stdout: (line: string) => void;
  stderr: (line: string) => void;
};

async function post(
  options: AgentOptions,
  body: unknown
): Promise<{ ok: boolean; status: number; value: unknown }> {
  const request = options.fetchImplementation ?? fetch;
  const response = await request(new URL("/api/testing/runner", options.serverUrl).toString(), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${options.token}`,
    },
    body: JSON.stringify(body),
    signal: options.signal,
  });
  const value = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, value };
}

async function executeJob(
  job: z.infer<typeof jobSchema>,
  options: AgentOptions,
  io: AgentIo
): Promise<void> {
  const validated = await validateTestingProjectManifest(job.manifest);
  if (!validated.ok) {
    await post(options, {
      action: "complete",
      jobId: job.id,
      error: `Invalid project: ${validated.errors[0]?.message ?? "unknown"}`,
    });
    io.stderr(`  job ${job.id}: the project could not be validated`);
    return;
  }

  const content = validated.manifest;
  const runtime = resolveRuntimeConfig(
    {
      baseUrlReference: content.backend.baseUrlReference,
      secretAliases: content.environments.flatMap((environment) =>
        environment.secretReferences.map((reference) => reference.name)
      ),
    },
    options.environment
  );
  if (runtime.errors.length > 0) {
    const detail = runtime.errors.map((error) => `${error.variable} ${error.reason}`).join("; ");
    await post(options, { action: "complete", jobId: job.id, error: detail });
    io.stderr(`  job ${job.id}: ${detail}`);
    return;
  }

  const selection = selectCases(content, {
    ...(job.suiteId ? { suiteId: job.suiteId } : {}),
    stopOnFailure: false,
  });
  if (!selection.ok) {
    await post(options, { action: "complete", jobId: job.id, error: selection.message });
    return;
  }

  try {
    const run = await runProject({
      content,
      cases: selection.cases,
      baseUrl: runtime.baseUrl,
      secretValues: Object.values(runtime.secrets),
      name: selection.suiteName ?? `${content.backend.name} — runner`,
      ...(job.suiteId ? { suiteId: job.suiteId } : {}),
      stopOnFailure: selection.stopOnFailure,
      timeoutMs: options.timeoutMs,
      ...(options.fetchImplementation ? { fetchImplementation: options.fetchImplementation } : {}),
    });
    await post(options, { action: "complete", jobId: job.id, run });
    io.stdout(
      `  job ${job.id}: ${run.passed}/${run.total} passed · ${run.failed} failed · ${run.errors} errored`
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "The run could not complete";
    // Always reported: a job that failed silently stays claimed until its lease
    // expires, which looks like a hung runner rather than a failed run.
    await post(options, { action: "complete", jobId: job.id, error: message });
    io.stderr(`  job ${job.id}: ${message}`);
  }
}

export async function runAgent(options: AgentOptions, io: AgentIo): Promise<number> {
  const interval = options.pollIntervalMs ?? 5_000;
  io.stdout(`Runner polling ${options.serverUrl} every ${Math.round(interval / 1_000)}s`);

  let polls = 0;
  while (!options.signal?.aborted) {
    if (options.maxPolls !== undefined && polls >= options.maxPolls) break;
    polls += 1;

    let claimed;
    try {
      claimed = await post(options, { action: "claim" });
    } catch (error) {
      io.stderr(
        `  could not reach the control plane: ${error instanceof Error ? error.message : "unknown"}`
      );
      await sleep(interval, options.signal);
      continue;
    }

    if (claimed.status === 401) {
      io.stderr("  the runner token was rejected. Register the runner again.");
      return 2;
    }
    const parsed = claimResponseSchema.safeParse(claimed.value);
    if (!parsed.success) {
      io.stderr("  the control plane returned an unexpected response.");
      await sleep(interval, options.signal);
      continue;
    }

    const job = parsed.data.data.job;
    if (!job) {
      await sleep(interval, options.signal);
      continue;
    }
    io.stdout(`  claimed job ${job.id} for backend ${job.backendId}`);
    await executeJob(job, options, io);
  }

  return 0;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });
}
