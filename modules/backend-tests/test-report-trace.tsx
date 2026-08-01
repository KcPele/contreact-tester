"use client";

import { Copy, Waypoints } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { traceFromExchange } from "@/lib/testing/tracing";
import type { TestCaseRunResult } from "@/lib/testing/types";

/**
 * The trace this request belongs to.
 *
 * A failing test says *that* an endpoint broke; the server's traces say
 * *where*. Surfacing the id turns two separate investigations into one lookup,
 * and it is the response's id when the backend echoed one — that is the trace
 * the server actually recorded against.
 */
export function TestReportTrace({ result }: { result: TestCaseRunResult }) {
  const trace = traceFromExchange({
    requestHeaders: result.request?.headers ?? {},
    ...(result.response ? { responseHeaders: result.response.headers } : {}),
  });
  if (!trace) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/50 px-3 py-2">
      <Waypoints className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="text-xs text-muted-foreground">Trace</span>
      <code className="min-w-0 flex-1 truncate font-mono text-xs">{trace.traceId}</code>
      <Button
        type="button"
        size="xs"
        variant="ghost"
        onClick={() => {
          void navigator.clipboard
            .writeText(trace.traceId)
            .then(() => toast.success("Trace ID copied"))
            .catch(() => toast.error("Clipboard is unavailable in this browser"));
        }}
      >
        <Copy data-icon="inline-start" /> Copy
      </Button>
    </div>
  );
}
