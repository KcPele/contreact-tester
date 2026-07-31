"use client";

import { useRef } from "react";
import { FileJson, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useArazzoTransfer } from "./arazzo-transfer-hook";

/**
 * Arazzo import and export beside the workflow list.
 *
 * Import shows what it read and what it could not match, and stops there. The
 * plan is deliberately not applied automatically: Arazzo describes a sequence
 * of calls, and mapping those onto real endpoints is a judgement that belongs
 * to a person.
 */
export function ArazzoTransferPanel({ backendId }: { backendId: string }) {
  const transfer = useArazzoTransfer(backendId);
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex flex-col gap-2 rounded-xl border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-medium">
            <FileJson className="size-4" /> Arazzo interchange
          </p>
          <p className="text-xs text-muted-foreground">
            Read a workflow written for other tooling, or export one for it. Export is available
            from each workflow card.
          </p>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) transfer.importDocument(file);
            event.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => fileRef.current?.click()}
        >
          <Upload data-icon="inline-start" /> Read Arazzo document
        </Button>
      </div>

      {transfer.error ? (
        <p className="text-sm text-destructive">{transfer.error}</p>
      ) : null}

      {transfer.plan ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">{transfer.plan.workflowName}</p>
          <ul className="flex flex-col gap-1">
            {transfer.plan.steps.map((step) => (
              <li
                key={step.stepId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
              >
                <span className="min-w-0 truncate">{step.description}</span>
                <span className="flex flex-wrap items-center gap-2">
                  {step.operationKey ? (
                    <span className="font-mono text-muted-foreground">{step.operationKey}</span>
                  ) : null}
                  {step.expectedStatuses.length > 0 ? (
                    <Badge variant="outline">{step.expectedStatuses.join(", ")}</Badge>
                  ) : null}
                  <Badge variant={step.matchedEndpointId ? "secondary" : "destructive"}>
                    {step.matchedEndpointId ? "matched" : "no matching endpoint"}
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
          {transfer.plan.unmatched.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              {transfer.plan.unmatched.length} step(s) reference an operation this backend does
              not have. Import the provider&apos;s spec first, then read the document again.
            </p>
          ) : null}
          {transfer.plan.warnings.map((warning) => (
            <p key={warning} className="text-xs text-muted-foreground">
              {warning}
            </p>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={transfer.clear}
          >
            Dismiss
          </Button>
        </div>
      ) : null}
    </div>
  );
}
