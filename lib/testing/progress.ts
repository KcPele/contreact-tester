import { immutableSnapshot } from "./snapshots";
import type { ApiTestRun, TestCaseRunResult, WorkflowPhase } from "./types";

type ProgressBase = {
  timestamp: string;
};

export type TestRunProgressEvent = ProgressBase & {
  scope: "run";
  state: "queued" | "running" | "completed";
  runId: string;
  status?: ApiTestRun["status"];
};

export type TestCaseProgressEvent = ProgressBase & {
  scope: "case";
  state: "queued" | "running" | "completed" | "skipped";
  testCaseId: string;
  runId?: string;
  caseIndex?: number;
  totalCases?: number;
  phase?: WorkflowPhase;
  stepId?: string;
  iterationId?: string;
  dataRowId?: string;
  attempt?: number;
  status?: TestCaseRunResult["status"];
};

export type TestProgressEvent = TestRunProgressEvent | TestCaseProgressEvent;
export type TestProgressCallback = (event: TestProgressEvent) => void;

export type CaseProgressContext = {
  runId?: string;
  caseIndex?: number;
  totalCases?: number;
  phase?: WorkflowPhase;
  stepId?: string;
  iterationId?: string;
  dataRowId?: string;
  executionId?: string;
};

export function emitProgress(
  callback: TestProgressCallback | undefined,
  event: TestProgressEvent
): void {
  if (!callback) return;
  try {
    callback(immutableSnapshot(event));
  } catch {
    // Observers cannot alter execution or its terminal state.
  }
}

export function caseProgressEvent(
  testCaseId: string,
  state: TestCaseProgressEvent["state"],
  timestamp: string,
  context: CaseProgressContext = {},
  details: Pick<TestCaseProgressEvent, "attempt" | "status"> = {}
): TestCaseProgressEvent {
  return {
    scope: "case",
    state,
    timestamp,
    testCaseId,
    ...context,
    ...details,
  };
}
