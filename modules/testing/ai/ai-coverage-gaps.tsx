"use client";

import { Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import type { TestingProjectManifest } from "@/lib/testing/project-manifest";
import {
  CitationList,
  FactList,
  HypothesisList,
  ProposalList,
  ProvenanceLine,
  WarningList,
} from "./ai-analysis-sections";
import { AiFailureAlert } from "./ai-failure-alert";
import { useAiCoverageGaps } from "./use-ai-coverage-gaps";

/**
 * Which of the deterministic coverage gaps to close first.
 *
 * The gaps themselves are computed without a model — the taxonomy already
 * names them. What the model adds is ordering and rationale, which is a
 * judgement call and is therefore presented as one, with its evidence attached.
 */

const PRIORITY_STYLES: Record<"low" | "medium" | "high", string> = {
  high: "bg-destructive/10 text-destructive",
  medium: "bg-muted text-muted-foreground",
  low: "bg-muted text-muted-foreground",
};

export function AiCoverageGaps({
  backendId,
  buildManifest,
}: {
  backendId: string;
  buildManifest: () => Promise<TestingProjectManifest>;
}) {
  const analysis = useAiCoverageGaps(backendId, buildManifest);

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <Sparkles className="size-4" /> Which gaps to close first
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={analysis.isPending}
            onClick={analysis.analyze}
          >
            {analysis.isPending ? <Spinner data-icon="inline-start" /> : null}
            {analysis.result ? "Prioritise again" : "Prioritise"}
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          The gaps are computed deterministically. The model only orders them and says why, from
          the same value-free metadata the committed project carries.
        </p>

        <AiFailureAlert title="Coverage analysis failed" error={analysis.error} />

        {analysis.result ? (
          <div className="flex flex-col gap-4">
            <p className="text-sm">{analysis.result.output.summary}</p>

            <section className="flex flex-col gap-2">
              <h4 className="text-xs font-medium text-muted-foreground">Ordered gaps</h4>
              <ul className="flex flex-col gap-2">
                {analysis.result.output.gaps.map((gap) => (
                  <li key={gap.gapId} className="rounded-lg border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className={PRIORITY_STYLES[gap.priority]}>{gap.priority}</Badge>
                      <span className="font-mono text-xs text-muted-foreground">{gap.gapId}</span>
                    </div>
                    <p className="mt-1 text-sm">{gap.rationale}</p>
                    <CitationList
                      citations={gap.operationIds.map((id) => ({
                        kind: "operation" as const,
                        id,
                      }))}
                    />
                  </li>
                ))}
              </ul>
            </section>

            <FactList facts={analysis.result.output.facts} />
            <HypothesisList hypotheses={analysis.result.output.hypotheses} />
            <ProposalList proposals={analysis.result.output.proposals} />
            <WarningList warnings={analysis.result.output.warnings} />
            <ProvenanceLine provenance={analysis.result.provenance} />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
