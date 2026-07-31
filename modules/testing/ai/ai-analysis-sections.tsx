"use client";

import { Badge } from "@/components/ui/badge";
import type { AnalysisCitation } from "@/lib/ai/schemas/analysis-output";
import type { AiAnalysisProvenance } from "@/lib/testing/ai/analysis-types";

/**
 * Shared rendering for analysis output.
 *
 * Facts and hypotheses are shown apart and labelled, because the difference is
 * the entire value of the output: a fact is grounded in cited evidence, a
 * hypothesis is the model guessing. Collapsing them would turn a guess into a
 * finding, which is exactly the false confidence this feature has to avoid.
 *
 * Every claim keeps its citations, and every proposal is marked review-only —
 * the model cannot decide pass or fail, and nothing it writes is applied.
 */

export function CitationList({ citations }: { citations: readonly AnalysisCitation[] }) {
  if (citations.length === 0) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {citations.map((citation) => (
        <Badge
          key={`${citation.kind}:${citation.id}`}
          variant="outline"
          className="font-mono text-[0.65rem]"
        >
          {citation.kind}:{citation.id}
        </Badge>
      ))}
    </div>
  );
}

export function FactList({
  facts,
}: {
  facts: readonly { statement: string; citations: readonly AnalysisCitation[] }[];
}) {
  if (facts.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-xs font-medium text-muted-foreground">
        Grounded in the evidence
      </h4>
      <ul className="flex flex-col gap-2">
        {facts.map((fact) => (
          <li key={fact.statement} className="rounded-lg border p-3">
            <p className="text-sm">{fact.statement}</p>
            <CitationList citations={fact.citations} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function HypothesisList({
  hypotheses,
}: {
  hypotheses: readonly {
    statement: string;
    confidence: "low" | "medium" | "high";
    citations: readonly AnalysisCitation[];
    uncertainties: readonly string[];
  }[];
}) {
  if (hypotheses.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-xs font-medium text-muted-foreground">
        Hypotheses — not established, check before acting
      </h4>
      <ul className="flex flex-col gap-2">
        {hypotheses.map((hypothesis) => (
          <li key={hypothesis.statement} className="rounded-lg border border-dashed p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="min-w-0 text-sm">{hypothesis.statement}</p>
              <Badge variant="secondary">{hypothesis.confidence} confidence</Badge>
            </div>
            {hypothesis.uncertainties.length > 0 && (
              <ul className="mt-2 flex list-disc flex-col gap-1 pl-4 text-xs text-muted-foreground">
                {hypothesis.uncertainties.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
            <CitationList citations={hypothesis.citations} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ProposalList({
  proposals,
}: {
  proposals: readonly {
    kind: string;
    title: string;
    rationale: string;
    citations: readonly AnalysisCitation[];
  }[];
}) {
  if (proposals.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-xs font-medium text-muted-foreground">
        Proposals — review only, nothing is applied
      </h4>
      <ul className="flex flex-col gap-2">
        {proposals.map((proposal) => (
          <li key={proposal.title} className="rounded-lg border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{proposal.kind}</Badge>
              <span className="text-sm font-medium">{proposal.title}</span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{proposal.rationale}</p>
            <CitationList citations={proposal.citations} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function WarningList({ warnings }: { warnings: readonly string[] }) {
  if (warnings.length === 0) return null;
  return (
    <ul className="flex list-disc flex-col gap-1 pl-4 text-xs text-muted-foreground">
      {warnings.map((warning) => (
        <li key={warning}>{warning}</li>
      ))}
    </ul>
  );
}

export function ProvenanceLine({ provenance }: { provenance: AiAnalysisProvenance }) {
  return (
    <p className="text-xs text-muted-foreground">
      {provenance.provider} · {provenance.resolvedModel} · {provenance.promptName}@
      {provenance.promptVersion} · ${provenance.effectiveCostUsd.toFixed(4)} ·{" "}
      {provenance.durationMs}ms
    </p>
  );
}
