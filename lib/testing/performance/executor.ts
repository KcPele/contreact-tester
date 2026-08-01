import { runTestCase, type RequestExecutor, type RunnerDependencies } from "../case-runner";
import { defaultRunnerDependencies } from "../case-runner";
import type { ApiTestCase, TestCaseRunResult } from "../types";
import { buildPerformanceReport, type PerformanceReport } from "./report";
import { iterationsPerUser, userStartOffsets, type PerformanceProfile } from "./profile";

/**
 * Repeated execution under modest concurrency.
 *
 * Reuses `runTestCase`, so a performance run and a functional run evaluate the
 * same assertions the same way. A separate "performance mode" that skipped
 * assertions would measure a request nobody actually makes — and would report
 * fast responses that were also wrong.
 *
 * The time limit is a hard stop rather than a target. An abandoned iteration is
 * counted and reported, because silently truncating a run makes throughput look
 * better than it was.
 */

export type PerformanceRunInput = {
  profile: PerformanceProfile;
  cases: readonly ApiTestCase[];
  execute: RequestExecutor;
  dependencies?: RunnerDependencies;
  signal?: AbortSignal;
  /** Injected so tests need no real clock. */
  now?: () => Date;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
};

export type PerformanceRunOutcome = {
  report: PerformanceReport;
  results: TestCaseRunResult[];
};

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });
}

export async function runPerformanceProfile(
  input: PerformanceRunInput
): Promise<PerformanceRunOutcome> {
  const now = input.now ?? (() => new Date());
  const sleep = input.sleep ?? defaultSleep;
  const dependencies = input.dependencies ?? defaultRunnerDependencies;
  const startedAt = now();
  const deadline = startedAt.getTime() + input.profile.maxDurationMs;

  const offsets = userStartOffsets(input.profile);
  const perUser = iterationsPerUser(input.profile);
  const results: TestCaseRunResult[] = [];
  let abandonedIterations = 0;

  const users = offsets.map(async (offset, userIndex) => {
    await sleep(offset, input.signal);
    for (let iteration = 0; iteration < perUser[userIndex]; iteration += 1) {
      if (input.signal?.aborted || now().getTime() >= deadline) {
        // Everything this user had left is abandoned, not merely this pass.
        abandonedIterations += perUser[userIndex] - iteration;
        return;
      }
      for (const testCase of input.cases) {
        if (input.signal?.aborted || now().getTime() >= deadline) break;
        const result = await runTestCase(
          { testCase, endpointId: testCase.endpointId },
          input.execute,
          dependencies,
          {}
        );
        results.push(result);
      }
      if (input.profile.thinkTimeMs > 0) {
        await sleep(input.profile.thinkTimeMs, input.signal);
      }
    }
  });

  await Promise.all(users);
  const completedAt = now();

  return {
    results,
    report: buildPerformanceReport({
      profileName: input.profile.name,
      results,
      startedAt,
      completedAt,
      abandonedIterations,
    }),
  };
}
