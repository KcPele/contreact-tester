"use client";

import { Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { TestCaseRunResult } from "@/lib/testing/types";
import { useFailureShrink } from "./use-failure-shrink";

/**
 * Reduces a failure to the smallest request that still reproduces it.
 *
 * An unshrunk generated failure is a transcript of everything the case happened
 * to send; a minimal one is a bug report. Each replay checks that the *same*
 * assertions still fail, so the minimal request never describes a different
 * bug than the one being investigated.
 */
export function TestReportShrink({
  backendId,
  result,
}: {
  backendId: string;
  result: TestCaseRunResult;
}) {
  const shrink = useFailureShrink(backendId, result);
  if (!shrink.available) return null;

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        disabled={shrink.busy}
        onClick={shrink.run}
      >
        {shrink.busy ? <Spinner data-icon="inline-start" /> : <Minimize2 data-icon="inline-start" />}
        Minimise failure
      </Button>

      {shrink.shrunk ? (
        <div className="rounded-lg border p-3">
          <p className="text-sm font-medium">
            {shrink.shrunk.applied.length === 0
              ? "Already minimal — every part of the request was needed."
              : `Removed ${shrink.shrunk.applied.length} of ${shrink.shrunk.applied.length + shrink.shrunk.rejected} candidates in ${shrink.shrunk.verifications} request(s).`}
          </p>
          {shrink.shrunk.applied.length > 0 ? (
            <ul className="mt-2 flex list-disc flex-col gap-1 pl-4 text-xs text-muted-foreground">
              {shrink.shrunk.applied.map((reduction) => (
                <li key={reduction.id}>{reduction.description}</li>
              ))}
            </ul>
          ) : null}
          <pre className="mt-2 max-h-40 overflow-auto rounded bg-muted/50 p-2 font-mono text-xs break-all whitespace-pre-wrap">
            {`${shrink.shrunk.request.method} ${shrink.shrunk.request.url}${
              shrink.shrunk.request.body ? `\n\n${shrink.shrunk.request.body}` : ""
            }`}
          </pre>
          {shrink.shrunk.budgetExhausted ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Stopped at the replay budget; a smaller reproduction may exist.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
