"use client";

import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { ApiTestRun } from "@/lib/testing/types";
import {
  FactList,
  HypothesisList,
  ProposalList,
  ProvenanceLine,
  WarningList,
} from "./ai-analysis-sections";
import { AiFailureAlert } from "./ai-failure-alert";
import { useAiFailureExplanation } from "./use-ai-failure-explanation";

/**
 * An explanation of why this run's cases failed.
 *
 * The button is offered only when something actually failed — asking a model to
 * explain a green run invites it to invent a problem. The output never decides
 * pass or fail; it separates what the evidence shows from what the model
 * suspects, and every proposal stays review-only.
 */
export function AiFailureExplanation({ run }: { run: ApiTestRun }) {
  const analysis = useAiFailureExplanation(run);

  if (!analysis.available && !analysis.result) {
    return null;
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border p-4" aria-label="AI failure analysis">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-heading text-base font-semibold">Explain the failures</h3>
          <p className="text-sm text-muted-foreground">
            {analysis.failures} failing case{analysis.failures === 1 ? "" : "s"} in this run. The
            analysis reads redacted evidence the server loads itself.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={analysis.isPending || !analysis.available}
          onClick={analysis.explain}
        >
          {analysis.isPending ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <Sparkles data-icon="inline-start" />
          )}
          {analysis.result ? "Explain again" : "Explain"}
        </Button>
      </div>

      <AiFailureAlert title="Failure analysis failed" error={analysis.error} />

      {analysis.result ? (
        <div className="flex flex-col gap-4">
          <FactList facts={analysis.result.output.facts} />
          <HypothesisList hypotheses={analysis.result.output.hypotheses} />
          <ProposalList proposals={analysis.result.output.proposals} />
          <WarningList warnings={analysis.result.output.warnings} />
          <ProvenanceLine provenance={analysis.result.provenance} />
        </div>
      ) : null}
    </section>
  );
}
