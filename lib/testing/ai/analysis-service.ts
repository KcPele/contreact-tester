import "server-only";

import type { AiModelGateway } from "@/lib/ai/gateway";
import {
  buildCoverageGapsPrompt,
  COVERAGE_GAPS_PROMPT_NAME,
  COVERAGE_GAPS_PROMPT_VERSION,
} from "@/lib/ai/prompts/coverage-gaps-v1";
import {
  buildFailureExplanationPrompt,
  FAILURE_EXPLANATION_PROMPT_NAME,
  FAILURE_EXPLANATION_PROMPT_VERSION,
} from "@/lib/ai/prompts/explain-failure-v1";
import {
  COVERAGE_ANALYSIS_JSON_SCHEMA,
  FAILURE_ANALYSIS_JSON_SCHEMA,
  parseCoverageAnalysisOutput,
  parseFailureAnalysisOutput,
  type CoverageAnalysisOutput,
  type FailureAnalysisOutput,
} from "@/lib/ai/schemas/analysis-output";
import {
  coverageAnalysisRequestSchema,
  failureAnalysisRequestSchema,
  type CoverageAnalysisRequest,
  type FailureAnalysisRequest,
} from "@/lib/ai/schemas/analysis-request";
import type { ApiTestRun, ApiTestSuite, ExecutableApiTestCase } from "@/lib/testing/types";
import type { AiAnalysisConfig } from "./analysis-config";
import {
  awaitAnalysisTask,
  completeAnalysis,
  createAnalysisSignals,
  rejectAnalysisPolicy,
  safeAnalysisError,
  validateAnalysisRequest,
} from "./analysis-completion";
import type { CoverageAnalysisResult, FailureAnalysisResult } from "./analysis-types";
import {
  buildCoverageEvidence,
  type ValueFreeOperationMetadata,
} from "./coverage-evidence";
import { buildFailureEvidence, failureEvidenceCitations } from "./failure-evidence";
import { deepFreeze } from "./immutable";

export type FailureAnalysisContext = Readonly<{
  signal: AbortSignal;
  teamId: string;
  userId: string;
  now?: () => Date;
  loadRun(input: Readonly<{
    teamId: string;
    backendId: string;
    runId: string;
    signal: AbortSignal;
  }>): Promise<Readonly<{ teamId: string; run: ApiTestRun }> | null>;
}>;

export type CoverageAnalysisSnapshot = Readonly<{
  teamId: string;
  backendId: string;
  operations: readonly ValueFreeOperationMetadata[];
  tests: readonly ExecutableApiTestCase[];
  suites: readonly ApiTestSuite[];
}>;

export type CoverageAnalysisContext = Readonly<{
  signal: AbortSignal;
  teamId: string;
  userId: string;
  now?: () => Date;
  loadCoverageSnapshot(input: Readonly<{
    teamId: string;
    backendId: string;
    signal: AbortSignal;
  }>): Promise<CoverageAnalysisSnapshot | null>;
}>;

export async function explainTestRunFailure(
  value: unknown,
  gateway: AiModelGateway,
  config: AiAnalysisConfig,
  context: FailureAnalysisContext
): Promise<FailureAnalysisResult> {
  const startedAt = Date.now();
  const request = validateAnalysisRequest<FailureAnalysisRequest>(
    value,
    failureAnalysisRequestSchema,
    "Failure analysis request violates the network contract."
  );
  const signals = createAnalysisSignals(context.signal, config.limits.timeoutMs);
  let loaded: Readonly<{ teamId: string; run: ApiTestRun }> | null;
  try {
    loaded = await awaitAnalysisTask(() => context.loadRun({
      teamId: context.teamId,
      backendId: request.backendId,
      runId: request.runId,
      signal: signals.signal,
    }), signals.signal);
  } catch (error) {
    return safeAnalysisError(error, signals.timeoutSignal, context.signal);
  }
  if (!loaded || loaded.teamId !== context.teamId) {
    rejectAnalysisPolicy("Failure evidence is outside the authenticated team scope.");
  }
  const run = loaded.run;
  if (run.id !== request.runId || run.backendId !== request.backendId ||
      run.completedAt !== request.completedAt) {
    rejectAnalysisPolicy("Failure evidence is stale or outside the requested backend scope.");
  }
  const snapshot = buildFailureEvidence(run);
  const prompt = buildFailureExplanationPrompt(snapshot.evidence);
  const completed = await completeAnalysis<FailureAnalysisOutput>({
    gateway,
    config,
    messages: prompt.messages,
    output: {
      name: "failure_analysis_v1",
      schema: FAILURE_ANALYSIS_JSON_SCHEMA,
      parse: (output) => parseFailureAnalysisOutput(output, {
        runId: run.id,
        citations: failureEvidenceCitations(snapshot.evidence),
      }),
    },
    promptName: FAILURE_EXPLANATION_PROMPT_NAME,
    promptVersion: FAILURE_EXPLANATION_PROMPT_VERSION,
    promptHash: prompt.hash,
    inputHash: snapshot.inputHash,
    redactionPolicyVersion: snapshot.redactionPolicyVersion,
    signal: signals.signal,
    callerSignal: context.signal,
    timeoutSignal: signals.timeoutSignal,
    startedAt,
    teamId: context.teamId,
    userId: context.userId,
    now: context.now,
  });
  return deepFreeze({ kind: "failure-explanation", ...completed });
}

export async function analyzeCoverageGaps(
  value: unknown,
  gateway: AiModelGateway,
  config: AiAnalysisConfig,
  context: CoverageAnalysisContext
): Promise<CoverageAnalysisResult> {
  const startedAt = Date.now();
  const request = validateAnalysisRequest<CoverageAnalysisRequest>(
    value,
    coverageAnalysisRequestSchema,
    "Coverage analysis request violates the network contract."
  );
  const signals = createAnalysisSignals(context.signal, config.limits.timeoutMs);
  let loaded: CoverageAnalysisSnapshot | null;
  try {
    loaded = await awaitAnalysisTask(() => context.loadCoverageSnapshot({
      teamId: context.teamId,
      backendId: request.backendId,
      signal: signals.signal,
    }), signals.signal);
  } catch (error) {
    return safeAnalysisError(error, signals.timeoutSignal, context.signal);
  }
  if (!loaded || loaded.teamId !== context.teamId || loaded.backendId !== request.backendId) {
    rejectAnalysisPolicy("Coverage snapshot is outside the requested backend scope.");
  }
  const snapshot = buildCoverageEvidence(loaded);
  if (snapshot.inputHash !== request.snapshotHash) {
    rejectAnalysisPolicy("Coverage snapshot is stale and must be refreshed.");
  }
  if (snapshot.evidence.gaps.length === 0) {
    rejectAnalysisPolicy("Coverage snapshot contains no deterministic gaps to analyze.");
  }
  const prompt = buildCoverageGapsPrompt(snapshot.evidence);
  const scope = {
    backendId: request.backendId,
    gaps: snapshot.evidence.gaps.map((gap) => ({
      gapId: gap.gapId,
      operationCitationId: gap.operationCitationId,
      testIds: gap.relatedTestIds,
      suiteIds: gap.relatedSuiteIds,
    })),
    operationIds: snapshot.evidence.operations.map((operation) => operation.citationId),
    endpointIds: snapshot.evidence.operations.map((operation) => operation.endpointId),
    testIds: snapshot.evidence.tests.map((test) => test.testId),
    suiteIds: snapshot.evidence.suites.map((suite) => suite.suiteId),
  };
  const completed = await completeAnalysis<CoverageAnalysisOutput>({
    gateway,
    config,
    messages: prompt.messages,
    output: {
      name: "coverage_analysis_v1",
      schema: COVERAGE_ANALYSIS_JSON_SCHEMA,
      parse: (output) => parseCoverageAnalysisOutput(output, scope),
    },
    promptName: COVERAGE_GAPS_PROMPT_NAME,
    promptVersion: COVERAGE_GAPS_PROMPT_VERSION,
    promptHash: prompt.hash,
    inputHash: snapshot.inputHash,
    redactionPolicyVersion: snapshot.redactionPolicyVersion,
    signal: signals.signal,
    callerSignal: context.signal,
    timeoutSignal: signals.timeoutSignal,
    startedAt,
    teamId: context.teamId,
    userId: context.userId,
    now: context.now,
  });
  return deepFreeze({ kind: "coverage-gaps", ...completed });
}
