"use client";

import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { useQuarantineStore } from "@/lib/stores/quarantine-store";
import { useGatePolicyStore } from "@/lib/stores/gate-policy-store";
import { QualityBaseline } from "./quality-baseline";
import { QualityCoverage } from "./quality-coverage";
import { QualityFlakyTests } from "./quality-flaky-tests";
import { QualityKpiRow } from "./quality-kpi-row";
import { QualityQuarantine } from "./quality-quarantine";
import { QualityRunComparison } from "./quality-run-comparison";
import { QualitySpecLint } from "./quality-spec-lint";
import { QualityThresholds } from "./quality-thresholds";
import { QualityUndocumented } from "./quality-undocumented";
import { QualitySuiteAudit } from "./quality-suite-audit";
import { AiQualityPanel } from "./ai/ai-quality-panel";
import { AiCoverageGaps } from "./ai/ai-coverage-gaps";
import { useProjectManifestTransfer } from "./use-project-manifest-transfer";
import { QualityTaxonomy } from "./quality-taxonomy";
import { QualityTrends } from "./quality-trends";
import { useTestingQuality } from "./use-testing-quality";

/**
 * Change-first quality report.
 *
 * The order answers the questions a lead actually opens this for: is it
 * healthy, what regressed, what is flaky, what is untested, what did it cost.
 * A flat pass/fail table answers none of those, so what changed leads and the
 * raw history sits behind the Run history tab.
 */
export function TestingQualityDashboard({ backendId }: { backendId: string }) {
  const quality = useTestingQuality(backendId);
  const release = useQuarantineStore((state) => state.release);
  const saveThreshold = useGatePolicyStore((state) => state.save);
  const removeThreshold = useGatePolicyStore((state) => state.remove);
  const setEnabled = useGatePolicyStore((state) => state.setEnabled);
  const transfer = useProjectManifestTransfer(backendId);

  if (!quality.hydrated) return <Skeleton className="min-h-[28rem] rounded-xl" />;

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-labelledby="quality-title">
      <div>
        <h2 id="quality-title" className="font-heading text-xl font-semibold">Quality report</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          What changed since the last run, what is quarantined, and what is still untested — from
          the latest {quality.trend.runCount} runs.
        </p>
      </div>

      <QualityKpiRow kpis={quality.kpis} />

      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <QualityRunComparison comparison={quality.comparison} error={quality.comparisonError} />
        <QualityQuarantine
          views={quality.quarantine}
          onRelease={(testCaseId) => release(backendId, testCaseId)}
        />
      </div>

      <QualityTrends trend={quality.trend} />

      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <QualityBaseline backendId={backendId} latestRun={quality.runs[0]} />
        <QualityTaxonomy report={quality.taxonomy} />
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <QualityThresholds
          assertions={quality.gateAssertions}
          report={quality.thresholds}
          onToggle={(assertionId, enabled) => setEnabled(backendId, assertionId, enabled)}
          onRemove={(assertionId) => removeThreshold(backendId, assertionId)}
          onAddSuggested={(assertion) => {
            const result = saveThreshold(backendId, assertion);
            if (!result.ok) toast.error(result.errors[0]?.message ?? "That threshold is not valid.");
          }}
        />
        <QualitySpecLint report={quality.specQuality} />
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <QualityFlakyTests
          tests={quality.flaky}
          caseNames={quality.caseNames}
          backendId={backendId}
        />
        <QualityCoverage coverage={quality.coverage} />
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <QualityUndocumented report={quality.undocumented} />
        <AiQualityPanel metrics={quality.aiQuality} />
      </div>

      <QualitySuiteAudit report={quality.audit} />

      <AiCoverageGaps backendId={backendId} buildManifest={transfer.buildManifest} />

    </section>
  );
}
