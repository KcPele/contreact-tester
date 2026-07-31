"use client";

import { useState } from "react";
import { CheckCheck, FileCode2, Sparkles } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { AiFailureAlert } from "./ai-failure-alert";
import {
  CONTRACT_DRAFT_GOALS,
  useAiContractDrafts,
  type ContractDraftGoal,
} from "./use-ai-contract-drafts";

/**
 * Contract drafts from an ABI.
 *
 * Only view and pure functions are offered to the model, and every proposal is
 * read-only, anonymous, and saved disabled. Drafting a transaction would invite
 * someone to approve one without thinking about gas or irreversibility, so
 * those cases stay hand-authored on the contract page.
 */

const GOAL_LABELS: Record<ContractDraftGoal, string> = {
  "happy-path": "Happy path",
  negative: "Negative",
  boundary: "Boundary",
  revert: "Reverts",
};

export function AiContractDraftGenerator() {
  const drafts = useAiContractDrafts();
  const [selected, setSelected] = useState<Set<string>>(new Set());

  function toggle(draftId: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(draftId)) next.delete(draftId);
      else next.add(draftId);
      return next;
    });
  }

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileCode2 className="size-4" /> Contract test drafts
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {drafts.contracts.length === 0 ? (
          <Alert>
            <FileCode2 />
            <AlertTitle>No contracts yet</AlertTitle>
            <AlertDescription>
              Add a contract with its ABI before generating drafts.
            </AlertDescription>
          </Alert>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Reads the ABI and proposes read-only cases. Only view and pure functions are offered
              — anything that changes chain state is authored by hand.
            </p>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">Contract</span>
                <Select value={drafts.contractId} onValueChange={drafts.setContractId}>
                  <SelectTrigger aria-label="Choose contract">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {drafts.contracts.map((contract) => (
                      <SelectItem key={contract.id} value={contract.id}>
                        {contract.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">Goals</span>
                <div className="flex flex-wrap gap-2">
                  {CONTRACT_DRAFT_GOALS.map((goal) => (
                    <label key={goal} className="flex items-center gap-1.5 text-xs">
                      <Switch
                        size="sm"
                        checked={drafts.goals.includes(goal)}
                        onCheckedChange={() => drafts.toggleGoal(goal)}
                        aria-label={GOAL_LABELS[goal]}
                      />
                      {GOAL_LABELS[goal]}
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <Button
              className="w-full sm:w-fit"
              onClick={drafts.generate}
              disabled={drafts.isPending}
            >
              {drafts.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Sparkles data-icon="inline-start" />
              )}
              {drafts.isPending ? "Generating drafts…" : "Generate contract drafts"}
            </Button>
          </>
        )}

        <AiFailureAlert title="Contract draft generation failed" error={drafts.error} />

        {drafts.generation ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">
                  Review {drafts.generation.drafts.length} draft
                  {drafts.generation.drafts.length === 1 ? "" : "s"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {drafts.generation.provenance.provider} ·{" "}
                  {drafts.generation.provenance.resolvedModel} · $
                  {drafts.generation.provenance.effectiveCostUsd.toFixed(4)}
                </p>
              </div>
              <Button
                onClick={() => {
                  drafts.approve(selected);
                  setSelected(new Set());
                }}
                disabled={selected.size === 0}
              >
                <CheckCheck data-icon="inline-start" />
                Save {selected.size || ""} disabled
              </Button>
            </div>

            <ul className="flex flex-col gap-2">
              {drafts.generation.drafts.map((draft) => (
                <li key={draft.draftId} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium">
                          {draft.testCase.name}
                        </span>
                        <Badge variant="outline">{draft.risk} risk</Badge>
                        <Badge variant="secondary">read-only</Badge>
                      </div>
                      <p className="mt-1 font-mono text-xs text-muted-foreground">
                        {draft.testCase.functionSignature}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">{draft.purpose}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {draft.testCase.assertions.length} assertion
                        {draft.testCase.assertions.length === 1 ? "" : "s"} · {draft.rationale}
                      </p>
                    </div>
                    <Switch
                      size="sm"
                      checked={selected.has(draft.draftId)}
                      onCheckedChange={() => toggle(draft.draftId)}
                      aria-label={`Select ${draft.testCase.name}`}
                    />
                  </div>
                </li>
              ))}
            </ul>

            {drafts.generation.warnings.length > 0 ? (
              <Alert>
                <Sparkles />
                <AlertTitle>Generation notes</AlertTitle>
                <AlertDescription>
                  <ul className="flex list-disc flex-col gap-1 pl-4">
                    {drafts.generation.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
