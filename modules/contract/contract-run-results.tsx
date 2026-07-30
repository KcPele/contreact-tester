"use client";

import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleMinus,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CHAINS, isSupportedChainId } from "@/lib/chains";
import type { ContractRunEvidence } from "@/lib/testing/contract-types";
import type {
  ApiTestRun,
  AssertionResult,
  TestCaseRunResult,
} from "@/lib/testing/types";

const STATUS_ICON = {
  passed: CheckCircle2,
  failed: XCircle,
  error: CircleAlert,
  skipped: CircleMinus,
} as const;

/** The latest contract test run: summary plus per-case evidence. */
export function ContractRunResults({ run }: { run: ApiTestRun }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={run.status === "passed" ? "secondary" : run.status === "failed" ? "destructive" : "outline"}>
          {run.status}
        </Badge>
        <span className="text-xs text-muted-foreground">
          {run.passed} passed · {run.failed} failed · {run.errors} errored ·{" "}
          {run.skipped} skipped
        </span>
        <span className="ml-auto text-xs text-muted-foreground">
          {run.durationMs} ms · {new Date(run.startedAt).toLocaleTimeString()}
        </span>
      </div>
      <ul className="flex flex-col gap-1.5">
        {run.results.map((result) => (
          <RunCaseRow key={result.id} result={result} />
        ))}
      </ul>
    </div>
  );
}

function RunCaseRow({ result }: { result: TestCaseRunResult }) {
  const [expanded, setExpanded] = useState(result.status === "failed" || result.status === "error");
  const Icon = STATUS_ICON[result.status];
  const evidence = result.contract;

  return (
    <li className="rounded-md border">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setExpanded((current) => !current)}
          aria-label={`${expanded ? "Collapse" : "Expand"} ${result.testCaseName}`}
          aria-expanded={expanded}
        >
          {expanded ? <ChevronDown /> : <ChevronRight />}
        </Button>
        <Icon
          className={
            result.status === "passed"
              ? "size-4 text-primary"
              : result.status === "skipped"
                ? "size-4 text-muted-foreground"
                : "size-4 text-destructive"
          }
        />
        <span className="min-w-0 flex-1 truncate text-sm">{result.testCaseName}</span>
        {evidence ? <Badge variant="outline">{evidence.mode}</Badge> : null}
        <span className="text-xs text-muted-foreground">{result.durationMs} ms</span>
      </div>
      {expanded ? (
        <div className="flex flex-col gap-2 border-t px-3 py-2">
          {result.error ? (
            <p className="text-xs text-destructive">{result.error}</p>
          ) : null}
          {result.assertionResults.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {result.assertionResults.map((assertion) => (
                <AssertionLine key={assertion.assertionId} assertion={assertion} />
              ))}
            </ul>
          ) : null}
          {evidence ? <EvidenceDetail evidence={evidence} /> : null}
        </div>
      ) : null}
    </li>
  );
}

function AssertionLine({ assertion }: { assertion: AssertionResult }) {
  return (
    <li className="flex items-start gap-2 text-xs">
      {assertion.passed ? (
        <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-primary" />
      ) : (
        <XCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
      )}
      <div className="flex min-w-0 flex-col">
        <span className="font-medium">{assertion.label}</span>
        <span className="text-muted-foreground">{assertion.message}</span>
      </div>
    </li>
  );
}

function EvidenceDetail({ evidence }: { evidence: ContractRunEvidence }) {
  const explorerTx =
    evidence.transactionHash && isSupportedChainId(evidence.chainId)
      ? CHAINS[evidence.chainId].explorerTxUrl(evidence.transactionHash)
      : null;

  return (
    <dl className="flex flex-col gap-1 rounded-md bg-muted px-3 py-2 font-mono text-xs">
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <span className="text-muted-foreground">via {evidence.rpcHost}</span>
        {evidence.gasUsed ? (
          <span className="text-muted-foreground">gas {evidence.gasUsed}</span>
        ) : null}
        {evidence.receipt ? (
          <span className="text-muted-foreground">
            receipt {evidence.receipt.status} · {evidence.receipt.confirmations}{" "}
            conf · {evidence.receipt.logs.length} logs
          </span>
        ) : null}
      </div>
      {explorerTx ? (
        <a
          href={explorerTx}
          target="_blank"
          rel="noreferrer"
          className="break-all underline-offset-2 hover:underline"
        >
          {evidence.transactionHash}
        </a>
      ) : null}
      {evidence.revert?.reason ? (
        <span className="text-destructive">{evidence.revert.reason}</span>
      ) : null}
      {evidence.returnValue !== undefined ? (
        <span className="break-all text-muted-foreground">
          returned {JSON.stringify(evidence.returnValue)}
        </span>
      ) : null}
      {evidence.receipt && evidence.receipt.logs.length > 0 ? (
        <span className="text-muted-foreground">
          events{" "}
          {evidence.receipt.logs
            .map((log) => log.name ?? "(undecoded)")
            .join(" → ")}
        </span>
      ) : null}
    </dl>
  );
}
