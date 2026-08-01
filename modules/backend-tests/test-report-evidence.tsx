"use client";

import { ArrowDownToLine, ArrowUpFromLine, Copy } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createCurlCommand } from "@/lib/testing/replay-command";
import type { TestCaseRunResult } from "@/lib/testing/types";
import { formatDuration, formatEvidence } from "./test-reports-utils";
import { TestReportTrace } from "./test-report-trace";

function HeaderEvidence({ headers }: { headers: Record<string, string> }) {
  const entries = Object.entries(headers);
  if (entries.length === 0) return <p className="text-xs text-muted-foreground">No headers recorded.</p>;
  return (
    <dl className="grid gap-1 rounded-md bg-muted/50 p-2 font-mono text-xs">
      {entries.map(([name, value]) => (
        <div key={name} className="grid gap-1 sm:grid-cols-[minmax(7rem,0.35fr)_1fr]">
          <dt className="break-all text-muted-foreground">{name}</dt>
          <dd className="break-all">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function EvidenceBody({ label, value }: { label: string; value: unknown }) {
  if (value === undefined || value === "") return null;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <pre className="max-h-72 overflow-auto rounded-md bg-muted/50 p-3 font-mono text-xs whitespace-pre-wrap break-all">
        {formatEvidence(value)}
      </pre>
    </div>
  );
}

export function TestReportEvidence({ result }: { result: TestCaseRunResult }) {
  async function copyReplayCommand() {
    if (!result.request) return;
    try {
      await navigator.clipboard.writeText(createCurlCommand(result.request));
      toast.success("Redacted cURL command copied");
    } catch {
      toast.error("The browser could not copy the replay command.");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <TestReportTrace result={result} />
      <div className="grid gap-3 xl:grid-cols-2">
      <section className="flex min-w-0 flex-col gap-3 rounded-lg border p-3" aria-label="Request evidence">
        <div className="flex items-center justify-between gap-2 font-medium">
          <span className="flex items-center gap-2">
            <ArrowUpFromLine className="size-4 text-muted-foreground" /> Request
          </span>
          {result.request ? (
            <Button variant="ghost" size="xs" onClick={copyReplayCommand}>
              <Copy data-icon="inline-start" /> Copy cURL
            </Button>
          ) : null}
        </div>
        {result.request ? (
          <>
            <div className="flex min-w-0 items-center gap-2">
              <Badge variant="outline" className="font-mono">{result.request.method}</Badge>
              <span className="min-w-0 break-all font-mono text-xs">{result.request.url}</span>
            </div>
            <HeaderEvidence headers={result.request.headers} />
            <EvidenceBody label="Body" value={result.request.body} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">No request evidence was recorded.</p>
        )}
      </section>

      <section className="flex min-w-0 flex-col gap-3 rounded-lg border p-3" aria-label="Response evidence">
        <div className="flex items-center gap-2 font-medium">
          <ArrowDownToLine className="size-4 text-muted-foreground" /> Response
        </div>
        {result.response ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant="outline">HTTP {result.response.status}</Badge>
              <span className="text-muted-foreground">
                {formatDuration(result.response.durationMs)}
              </span>
              {result.response.bodyBytes !== undefined ? (
                <span className="text-muted-foreground">
                  {result.response.bodyBytes} bytes
                </span>
              ) : null}
            </div>
            <HeaderEvidence headers={result.response.headers} />
            <EvidenceBody label="Body" value={result.response.body} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">No response evidence was recorded.</p>
        )}
      </section>
      </div>
    </div>
  );
}
