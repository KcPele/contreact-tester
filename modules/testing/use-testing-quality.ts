"use client";

import { useMemo } from "react";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import {
  selectRunsForBackend,
  useTestRunsStore,
} from "@/lib/stores/test-runs-store";
import { aggregateApiCoverage } from "@/lib/testing/coverage-analytics";
import {
  aggregateRunHistory,
  detectFlakyTests,
} from "@/lib/testing/history-analytics";
import { compareApiTestRuns } from "@/lib/testing/run-comparison";
import { aggregateCoverageTaxonomy } from "@/lib/testing/coverage-taxonomy";
import { buildQualityKpis } from "@/lib/testing/quality-kpis";
import { buildQuarantineViews } from "@/lib/testing/quarantine";
import { selectQuarantine, useQuarantineStore } from "@/lib/stores/quarantine-store";
import { useGatePolicyStore } from "@/lib/stores/gate-policy-store";
import { useAiDraftApprovalsStore } from "@/lib/stores/ai-draft-approvals-store";
import { useAiDraftGenerationsStore } from "@/lib/stores/ai-draft-generations-store";
import { buildAiDraftQualityMetrics } from "@/lib/testing/ai/draft-telemetry";
import { evaluateAggregateAssertions } from "@/lib/testing/aggregate-assertions";
import { analyzeUndocumentedBehaviour } from "@/lib/testing/undocumented-behaviour";
import { lintSpecQuality } from "@/lib/testing/spec-quality";
import { auditSuite } from "@/lib/testing/suite-audit";

export function useTestingQuality(backendId: string) {
  const hydrated = useHydrated();
  const endpoints = useEndpointsStore((state) => state.endpoints);
  const testCases = useApiTestsStore((state) => state.testCases);
  const allRuns = useTestRunsStore((state) => state.runs);
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const quarantineState = useQuarantineStore((state) => state.byBackend);
  const gateState = useGatePolicyStore((state) => state.byBackend);
  const draftGenerations = useAiDraftGenerationsStore((state) => state.generations);
  const draftApprovals = useAiDraftApprovalsStore((state) => state.approvals);

  return useMemo(() => {
    const backendEndpoints = endpoints.filter(
      (endpoint) => (endpoint.backendId ?? defaultProfileId) === backendId
    );
    const endpointIds = new Set(backendEndpoints.map(({ id }) => id));
    const backendCases = testCases.filter(({ endpointId }) => endpointIds.has(endpointId));
    const runs = selectRunsForBackend(allRuns, backendId);
    let comparison;
    let comparisonError: string | undefined;
    if (runs.length >= 2) {
      try {
        comparison = compareApiTestRuns(runs[1], runs[0], {
          latency: { absolute: 50, relativeBasisPoints: 1_000 },
          payloadBytes: { absolute: 1_024, relativeBasisPoints: 1_000 },
        });
      } catch (error) {
        comparisonError = error instanceof Error
          ? error.message
          : "The latest runs could not be compared.";
      }
    }
    const flakyAnalyses = detectFlakyTests(runs, {
      minimumSamples: 3,
      minimumTransitions: 2,
      windowSize: 20,
    });
    const caseNames = new Map(backendCases.map(({ id, name }) => [id, name]));
    const trend = aggregateRunHistory(runs, { windowSize: 20 });
    const taxonomy = aggregateCoverageTaxonomy({
      endpoints: backendEndpoints,
      testCases: backendCases,
    });
    const quarantineViews = buildQuarantineViews({
      entries: selectQuarantine({ byBackend: quarantineState } as never, backendId),
      analyses: flakyAnalyses,
      names: caseNames,
      now: new Date(),
    });
    // Undocumented behaviour and thresholds describe the latest run; spec
    // quality describes the documentation and holds even before a first run.
    const latestRun = runs[0];
    const undocumented = latestRun
      ? analyzeUndocumentedBehaviour({ endpoints: backendEndpoints, run: latestRun })
      : undefined;
    const gateAssertions = gateState[backendId] ?? [];
    const thresholds = latestRun
      ? evaluateAggregateAssertions(gateAssertions, {
          run: latestRun,
          excludedCaseIds: (quarantineState[backendId] ?? []).map((entry) => entry.testCaseId),
          ...(undocumented ? { undocumentedFindingCount: undocumented.findings.length } : {}),
        })
      : undefined;

    // Acceptance is only reported once generations are recorded. Approvals
    // alone would compute to 100% forever, which is why the Step 4 dashboard
    // shipped without this metric.
    const aiQuality = buildAiDraftQualityMetrics({
      generations: draftGenerations,
      outcomes: draftApprovals.map((approval) => ({
        draftId: approval.draftId,
        testCaseId: approval.testCaseId,
        approvedAt: approval.approvedAt,
      })),
      backendId,
    });

    return {
      hydrated,
      runs,
      aiQuality,
      gateAssertions,
      thresholds,
      undocumented,
      specQuality: lintSpecQuality(backendEndpoints),
      audit: auditSuite({
        testCases: backendCases,
        runs,
        quarantine: quarantineState[backendId] ?? [],
        now: new Date(),
      }),
      trend,
      comparison,
      comparisonError,
      coverage: aggregateApiCoverage({
        endpoints: backendEndpoints,
        testCases: backendCases,
        runs,
      }),
      flaky: flakyAnalyses.filter(({ flaky }) => flaky),
      caseNames,
      taxonomy,
      quarantine: quarantineViews,
      kpis: buildQualityKpis({
        trend,
        coverage: taxonomy,
        ...(comparison ? { comparison } : {}),
        quarantine: quarantineViews,
        ...(runs[0] ? { latestRun: runs[0] } : {}),
        ...(aiQuality.measurable
          ? { aiDrafts: { approved: aiQuality.approved, generated: aiQuality.generated } }
          : {}),
      }),
    };
  }, [
    allRuns, backendId, defaultProfileId, endpoints, hydrated, testCases,
    quarantineState, gateState, draftGenerations, draftApprovals,
  ]);
}
