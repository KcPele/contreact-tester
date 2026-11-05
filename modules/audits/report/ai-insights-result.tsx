import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/shared/copy-button";
import type { AuditInsightsOutput } from "@/lib/audit/ai/insights-schema";
import type { AuditReport } from "@/lib/audit/types";

const PRIORITY_LABEL = { now: "Fix now", next: "Next sprint", later: "Backlog" } as const;

export function AiInsightsResult({ output, model, report }: { output: AuditInsightsOutput; model: string; report: AuditReport }) {
  const titleOf = (id: string) => report.findings.find((finding) => finding.id === id)?.title ?? id;
  return (
    <div className="flex flex-col gap-5 text-sm">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <Badge variant="outline">risk: {output.riskLevel}</Badge>
          <span className="text-xs text-muted-foreground">{model}</span>
        </div>
        <p className="leading-relaxed">{output.executiveSummary}</p>
      </div>

      {output.topRisks.length ? (
        <section>
          <h3 className="mb-2 font-medium">Top risks</h3>
          <ol className="list-decimal space-y-1 pl-5">
            {output.topRisks.map((risk) => <li key={risk.findingId}><span className="font-medium">{titleOf(risk.findingId)}</span> — {risk.why}</li>)}
          </ol>
        </section>
      ) : null}

      {output.plan.length ? (
        <section>
          <h3 className="mb-2 font-medium">Remediation plan</h3>
          <div className="grid gap-2 md:grid-cols-2">
            {output.plan.map((step) => (
              <div key={step.title} className="rounded-lg border p-3">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="font-medium">{step.title}</span>
                  <Badge variant="secondary">{PRIORITY_LABEL[step.priority]}</Badge>
                </div>
                <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">{step.steps.map((item) => <li key={item}>{item}</li>)}</ul>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {output.fixes.length ? (
        <section className="flex flex-col gap-3">
          <h3 className="font-medium">Suggested fixes</h3>
          {output.fixes.map((fix) => (
            <div key={`${fix.findingId}-${fix.language}`} className="rounded-lg border">
              <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
                <span className="truncate text-xs font-medium">{titleOf(fix.findingId)}</span>
                <CopyButton value={fix.snippet} />
              </div>
              <pre className="overflow-x-auto bg-muted p-3 font-mono text-xs">{fix.snippet}</pre>
              <p className="px-3 py-2 text-xs text-muted-foreground">{fix.explanation}</p>
            </div>
          ))}
        </section>
      ) : null}

      {output.warnings.length ? <p className="text-xs text-muted-foreground">⚠ {output.warnings.join(" ")}</p> : null}
    </div>
  );
}
