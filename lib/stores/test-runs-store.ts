import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  ApiTestRun,
  AssertionResult,
  TestCaseRunResult,
  TestRequestRecord,
  TestResponseRecord,
} from "@/lib/testing/types";
import { safeJSONStorage } from "./safe-storage";
import { mirrorTestRun } from "./sync/evidence-sync";
import { pinnedRunIds, useBaselinesStore } from "./baselines-store";
import { applyRetention, DEFAULT_RETENTION } from "@/lib/testing/retention";
import { parsePersistedTestRuns } from "./test-runs-schema";

/** @deprecated Retention is configurable per backend; this is the default cap. */
export const TEST_RUN_HISTORY_LIMIT = DEFAULT_RETENTION.maxRunsPerBackend;
export const REQUEST_BODY_LIMIT = 16_384;
export const RESPONSE_BODY_LIMIT = 65_536;

const REDACTED = "[REDACTED]";
const TRUNCATED = "… [truncated]";
const BEARER_TOKEN = /\b(Bearer)\s+[^\s,;]+/gi;
const BASIC_TOKEN = /\b(Basic)\s+[^\s,;]+/gi;
const JWT_TOKEN = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;
const SECRET_ASSIGNMENT = /\b(access[-_ ]?token|refresh[-_ ]?token|api[-_ ]?key|client[-_ ]?secret|password|authorization|session)\b(\s*[:=]\s*)["']?[^\s&,;"'}]+/gi;

export type TestResultFilter = "all" | TestCaseRunResult["status"];

export type TestRunSummary = Pick<
  ApiTestRun,
  "total" | "passed" | "failed" | "errors" | "skipped" | "durationMs" | "trigger"
>;

type TestRunsState = {
  runs: ApiTestRun[];
  startRun: (run: ApiTestRun) => void;
  replaceRunProgress: (runId: string, run: ApiTestRun) => void;
  completeRun: (runId: string, run: ApiTestRun) => void;
  deleteRun: (runId: string) => void;
  clearRuns: (backendId?: string) => void;
};

function truncate(value: string, limit: number): string {
  return value.length > limit ? `${value.slice(0, limit)}${TRUNCATED}` : value;
}

function isSensitiveKey(key: string): boolean {
  const normalized = key.replace(/[^a-z0-9]/gi, "").toLowerCase();
  return [
    "authorization",
    "auth",
    "cookie",
    "apikey",
    "token",
    "jwt",
    "secret",
    "password",
    "signature",
    "credential",
    "session",
  ].some((term) => normalized === term || normalized.endsWith(term));
}

function redactText(value: string): string {
  return value
    .replace(BEARER_TOKEN, `$1 ${REDACTED}`)
    .replace(BASIC_TOKEN, `$1 ${REDACTED}`)
    .replace(JWT_TOKEN, REDACTED)
    .replace(SECRET_ASSIGNMENT, (_match, key: string, separator: string) =>
      `${key}${separator}${REDACTED}`
    );
}

function collectSecretsFromUnknown(
  value: unknown,
  secrets: Set<string>,
  seen = new WeakSet<object>()
): void {
  if (value === null || typeof value !== "object" || seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    value.forEach((entry) => collectSecretsFromUnknown(entry, secrets, seen));
    return;
  }
  for (const [key, entry] of Object.entries(value)) {
    if (isSensitiveKey(key) && typeof entry === "string") secrets.add(entry);
    else collectSecretsFromUnknown(entry, secrets, seen);
  }
}

function collectRunSecrets(run: ApiTestRun): string[] {
  const secrets = new Set<string>();
  for (const result of run.results) {
    for (const [key, value] of Object.entries(result.request?.headers ?? {})) {
      if (!isSensitiveKey(key)) continue;
      secrets.add(value);
      const credential = value.match(/^\S+\s+(.+)$/)?.[1];
      if (credential) secrets.add(credential);
    }
    if (result.request) {
      try {
        const url = new URL(result.request.url);
        for (const [key, value] of url.searchParams) {
          if (isSensitiveKey(key)) secrets.add(value);
        }
      } catch {
        // Relative or templated URLs are still sanitized by redactUrl.
      }
      if (result.request.body) {
        try {
          collectSecretsFromUnknown(JSON.parse(result.request.body), secrets);
        } catch {
          const params = new URLSearchParams(result.request.body);
          for (const [key, value] of params) {
            if (isSensitiveKey(key)) secrets.add(value);
          }
        }
      }
    }
    for (const [key, value] of Object.entries(result.response?.headers ?? {})) {
      if (isSensitiveKey(key)) secrets.add(value);
    }
    collectSecretsFromUnknown(result.response?.body, secrets);
    for (const assertion of result.assertionResults) {
      collectSecretsFromUnknown(assertion.expected, secrets);
      collectSecretsFromUnknown(assertion.actual, secrets);
    }
  }
  return [...secrets].filter((secret) => secret.length > 0 && secret !== REDACTED);
}

function scrubKnownSecrets<T>(value: T, secrets: readonly string[]): T {
  if (typeof value === "string") {
    return [...secrets]
      .sort((a, b) => b.length - a.length)
      .reduce((text, secret) => text.split(secret).join(REDACTED), value) as T;
  }
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return value.map((entry) => scrubKnownSecrets(entry, secrets)) as T;
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, scrubKnownSecrets(entry, secrets)])
  ) as T;
}

function redactUrl(value: string): string {
  try {
    const url = new URL(value);
    for (const key of url.searchParams.keys()) {
      if (isSensitiveKey(key)) url.searchParams.set(key, REDACTED);
    }
    return truncate(url.toString(), 4_096);
  } catch {
    return truncate(redactText(value), 4_096);
  }
}

function redactHeaders(headers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).slice(0, 50).map(([key, value]) => [
      key,
      isSensitiveKey(key) ? REDACTED : truncate(redactText(value), 2_048),
    ])
  );
}

function redactUnknown(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === "string") return redactText(value);
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return "[Circular]";
  seen.add(value);

  if (Array.isArray(value)) return value.map((entry) => redactUnknown(entry, seen));

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      isSensitiveKey(key) ? REDACTED : redactUnknown(entry, seen),
    ])
  );
}

function boundedUnknown(value: unknown, limit: number): unknown {
  if (value === undefined) return undefined;
  const redacted = redactUnknown(value);
  try {
    const serialized = JSON.stringify(redacted);
    return serialized.length > limit ? truncate(serialized, limit) : redacted;
  } catch {
    return truncate(String(redacted), limit);
  }
}

function deepFreeze<T>(value: T, seen = new WeakSet<object>()): T {
  if (value === null || typeof value !== "object" || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

function redactRequestBody(body: string): string {
  try {
    return truncate(JSON.stringify(redactUnknown(JSON.parse(body))), REQUEST_BODY_LIMIT);
  } catch {
    const params = new URLSearchParams(body);
    if ([...params.keys()].some(isSensitiveKey)) {
      for (const key of params.keys()) {
        if (isSensitiveKey(key)) params.set(key, REDACTED);
      }
      return truncate(params.toString(), REQUEST_BODY_LIMIT);
    }
    return truncate(redactText(body), REQUEST_BODY_LIMIT);
  }
}

function snapshotRequest(request: TestRequestRecord | undefined): TestRequestRecord | undefined {
  if (!request) return undefined;
  return {
    method: request.method,
    url: redactUrl(request.url),
    headers: redactHeaders(request.headers),
    body: request.body === undefined ? undefined : redactRequestBody(request.body),
  };
}

function snapshotResponse(
  response: TestResponseRecord | undefined
): TestResponseRecord | undefined {
  if (!response) return undefined;
  return {
    status: response.status,
    headers: redactHeaders(response.headers),
    body: boundedUnknown(response.body, RESPONSE_BODY_LIMIT),
    durationMs: response.durationMs,
  };
}

function snapshotAssertion(assertion: AssertionResult): AssertionResult {
  return {
    ...assertion,
    expected: boundedUnknown(assertion.expected, REQUEST_BODY_LIMIT),
    actual: boundedUnknown(assertion.actual, RESPONSE_BODY_LIMIT),
    message: truncate(redactText(assertion.message), 4_096),
  };
}

function snapshotResult(result: TestCaseRunResult): TestCaseRunResult {
  return {
    ...result,
    testCaseName: truncate(result.testCaseName, 512),
    request: snapshotRequest(result.request),
    response: snapshotResponse(result.response),
    assertionResults: result.assertionResults.map(snapshotAssertion),
    error: result.error
      ? truncate(redactText(result.error), 4_096)
      : undefined,
  };
}

/** Creates a detached, redacted report record safe for local persistence. */
export function snapshotTestRun(run: ApiTestRun): ApiTestRun {
  const snapshot: ApiTestRun = {
    ...run,
    name: truncate(redactText(run.name), 512),
    results: run.results.map(snapshotResult),
  };
  return deepFreeze(scrubKnownSecrets(snapshot, collectRunSecrets(run)));
}

function replaceRun(runs: ApiTestRun[], runId: string, run: ApiTestRun): ApiTestRun[] {
  const index = runs.findIndex(({ id }) => id === runId);
  if (index === -1) return runs;
  const next = [...runs];
  next[index] = snapshotTestRun({ ...run, id: runId });
  return next;
}

/**
 * Retention runs against the configured policy and never evicts a run an
 * approved baseline depends on — dropping one would leave the baseline
 * pointing at nothing and break comparison silently.
 */
function retain(runs: ApiTestRun[]): ApiTestRun[] {
  const { baselines, retention } = useBaselinesStore.getState();
  const pinned = pinnedRunIds(baselines);
  const policies = new Set(Object.values(retention));
  // One global pass using the most permissive configured policy: a run is only
  // dropped when every backend's policy would drop it.
  const policy = [...policies, DEFAULT_RETENTION].reduce((widest, entry) => ({
    maxRunsPerBackend: Math.max(widest.maxRunsPerBackend, entry.maxRunsPerBackend),
    maxAgeDays: widest.maxAgeDays === 0 || entry.maxAgeDays === 0
      ? 0
      : Math.max(widest.maxAgeDays, entry.maxAgeDays),
  }));
  return applyRetention(runs, policy, { pinnedRunIds: pinned }).kept;
}

export const useTestRunsStore = create<TestRunsState>()(
  persist(
    (set) => ({
      runs: [],
      startRun: (run) =>
        set((state) => ({
          runs: retain([
            snapshotTestRun(run),
            ...state.runs.filter(({ id }) => id !== run.id),
          ]),
        })),
      replaceRunProgress: (runId, run) =>
        set((state) => ({ runs: replaceRun(state.runs, runId, run) })),
      completeRun: (runId, run) => {
        set((state) => ({ runs: replaceRun(state.runs, runId, run) }));
        // Mirrored so AI analysis has evidence it can load server-side rather
        // than evidence the caller chose. Never awaited: a mirror write must
        // not delay or fail the run it describes.
        void mirrorTestRun(run);
      },
      deleteRun: (runId) =>
        set((state) => ({ runs: state.runs.filter(({ id }) => id !== runId) })),
      clearRuns: (backendId) =>
        set((state) => ({
          runs: backendId
            ? state.runs.filter((run) => run.backendId !== backendId)
            : [],
        })),
    }),
    {
      name: "ct-test-runs",
      storage: safeJSONStorage(),
      partialize: ({ runs }) => ({ runs }),
      merge: (persisted, current) => {
        const persistedRuns = parsePersistedTestRuns(
          (persisted as { runs?: unknown } | undefined)?.runs
        );
        return {
          ...current,
          runs: retain(persistedRuns.map(snapshotTestRun)),
        };
      },
    }
  )
);

export function summarizeRun(run: ApiTestRun): TestRunSummary {
  const { total, passed, failed, errors, skipped, durationMs, trigger } = run;
  return { total, passed, failed, errors, skipped, durationMs, trigger };
}

export function filterRunResults(
  results: readonly TestCaseRunResult[],
  filter: TestResultFilter
): TestCaseRunResult[] {
  return filter === "all"
    ? [...results]
    : results.filter(({ status }) => status === filter);
}

export function selectRunsForBackend(
  runs: readonly ApiTestRun[],
  backendId: string
): ApiTestRun[] {
  return runs
    .filter((run) => run.backendId === backendId)
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}
