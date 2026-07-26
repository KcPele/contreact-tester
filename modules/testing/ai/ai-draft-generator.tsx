"use client";

import { useState } from "react";
import { AlertTriangle, Bot, CheckCheck, Sparkles } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { AiDraftCard } from "./ai-draft-card";
import {
  AI_DRAFT_GOALS,
  type AiDraftGoal,
  useAiTestDrafts,
} from "./use-ai-test-drafts";

const GOAL_LABELS: Record<AiDraftGoal, string> = {
  "happy-path": "Happy path",
  "negative-inputs": "Negative inputs",
  authentication: "Authentication",
  boundaries: "Boundaries",
  "schema-conformance": "Schema",
  "failure-recovery": "Recovery",
  performance: "Performance",
};

export function AiDraftGenerator({ backendId }: { backendId: string }) {
  const drafts = useAiTestDrafts(backendId);
  const [selectionByRequest, setSelectionByRequest] = useState<
    Record<string, Record<string, boolean>>
  >({});
  const requestId = drafts.generation?.provenance.requestId ?? "";
  const selection = selectionByRequest[requestId];
  const selected = new Set(
    drafts.generation?.drafts
      .filter(({ draftId }) => selection?.[draftId] !== false)
      .map(({ draftId }) => draftId) ?? []
  );

  function toggleDraft(draftId: string) {
    if (!requestId) return;
    setSelectionByRequest((current) => ({
      ...current,
      [requestId]: {
        ...current[requestId],
        [draftId]: !selected.has(draftId),
      },
    }));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-4" /> AI test drafts
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <p className="text-sm text-muted-foreground">
          Generate evidence-grounded drafts with the server-configured model. Nothing is saved or run until you explicitly approve it.
        </p>
        {drafts.endpoints.length === 0 ? (
          <Alert>
            <Bot />
            <AlertTitle>No endpoints available</AlertTitle>
            <AlertDescription>Add or import an endpoint before generating test drafts.</AlertDescription>
          </Alert>
        ) : (
          <>
            <div className="grid gap-4 lg:grid-cols-[minmax(14rem,0.45fr)_minmax(0,1fr)]">
              <Select value={drafts.endpointId} onValueChange={drafts.setEndpointId}>
                <SelectTrigger className="w-full" aria-label="Endpoint for AI test drafts">
                  <SelectValue placeholder="Choose an endpoint" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {drafts.endpoints.map((endpoint) => (
                      <SelectItem key={endpoint.id} value={endpoint.id}>
                        {endpoint.method} · {endpoint.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <div className="flex flex-wrap gap-2" aria-label="AI generation goals">
                {AI_DRAFT_GOALS.map((goal) => {
                  const active = drafts.goals.includes(goal);
                  return (
                    <Button
                      key={goal}
                      type="button"
                      size="sm"
                      variant={active ? "secondary" : "outline"}
                      aria-pressed={active}
                      onClick={() => drafts.toggleGoal(goal)}
                    >
                      {GOAL_LABELS[goal]}
                    </Button>
                  );
                })}
              </div>
            </div>
            <Button className="w-full sm:w-fit" onClick={drafts.generate} disabled={drafts.isPending}>
              {drafts.isPending ? <Spinner data-icon="inline-start" /> : <Sparkles data-icon="inline-start" />}
              {drafts.isPending ? "Generating review drafts…" : "Generate drafts"}
            </Button>
          </>
        )}

        {drafts.error ? (
          <Alert variant="destructive">
            <AlertTriangle />
            <AlertTitle>Draft generation failed</AlertTitle>
            <AlertDescription>{drafts.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {drafts.generation ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium">Review {drafts.generation.drafts.length} drafts</p>
                <p className="text-xs text-muted-foreground">
                  {drafts.generation.provenance.provider} · {drafts.generation.provenance.resolvedModel} · ${drafts.generation.provenance.effectiveCostUsd.toFixed(4)}
                </p>
              </div>
              <Button onClick={() => drafts.approve(selected)} disabled={selected.size === 0}>
                <CheckCheck data-icon="inline-start" /> Approve {selected.size} as disabled
              </Button>
            </div>
            {drafts.generation.warnings.length > 0 ? (
              <Alert>
                <AlertTriangle />
                <AlertTitle>Generation notes</AlertTitle>
                <AlertDescription>
                  {drafts.generation.warnings.map((warning) => <p key={warning}>{warning}</p>)}
                </AlertDescription>
              </Alert>
            ) : null}
            <div className="grid gap-3 xl:grid-cols-2">
              {drafts.generation.drafts.map((draft) => (
                <AiDraftCard
                  key={draft.draftId}
                  draft={draft}
                  selected={selected.has(draft.draftId)}
                  onToggle={() => toggleDraft(draft.draftId)}
                />
              ))}
            </div>
            {drafts.generation.coverageNotes.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {drafts.generation.coverageNotes.map((note) => (
                  <Badge key={note} variant="outline">{note}</Badge>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
