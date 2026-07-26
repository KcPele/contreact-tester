import { CheckCircle2, Circle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AiGeneratedTestDraft } from "@/lib/testing/ai/types";

export function AiDraftCard({
  draft,
  selected,
  onToggle,
}: {
  draft: AiGeneratedTestDraft;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <Card className={selected ? "ring-1 ring-ring" : undefined}>
      <CardHeader className="gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="text-base">{draft.testCase.name}</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">{draft.purpose}</p>
          </div>
          <Button
            type="button"
            variant={selected ? "default" : "outline"}
            size="icon-sm"
            aria-label={`${selected ? "Exclude" : "Include"} ${draft.testCase.name}`}
            aria-pressed={selected}
            onClick={onToggle}
          >
            {selected ? <CheckCircle2 /> : <Circle />}
          </Button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="outline">{draft.testCase.requestVariant}</Badge>
          <Badge variant="secondary">{draft.risk} risk</Badge>
          <Badge variant="outline">{draft.safety}</Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div>
          <p className="text-xs font-medium">Assertions</p>
          <ul className="mt-1 list-inside list-disc text-xs text-muted-foreground">
            {draft.testCase.assertions.map((assertion) => (
              <li key={assertion.id}>{assertion.label}</li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-muted-foreground">{draft.rationale}</p>
        {draft.coverageLabels.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {draft.coverageLabels.map((label) => (
              <Badge key={label} variant="outline">{label}</Badge>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
