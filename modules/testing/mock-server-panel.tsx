"use client";

import { Copy, Play, ServerCog } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useMockServer } from "./use-mock-server";

function ProbeResult({ probe }: { probe: ReturnType<typeof useMockServer>["probe"] }) {
  if (probe.status === "idle") return null;
  if (probe.status === "checking") {
    return (
      <p className="text-xs text-muted-foreground">
        <Spinner data-icon="inline-start" /> Calling the mock…
      </p>
    );
  }
  if (probe.status === "failed") {
    return (
      <Alert variant="destructive">
        <AlertTitle>Mock request failed</AlertTitle>
        <AlertDescription>{probe.message}</AlertDescription>
      </Alert>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <Badge variant="outline" className="w-fit font-mono text-xs">HTTP {probe.code}</Badge>
      {/* Bounded: a large response must scroll inside the panel, not grow it. */}
      <pre className="max-h-64 max-w-full overflow-auto rounded-lg border bg-muted/40 p-3 text-xs">
        <code>{probe.body || "(empty body)"}</code>
      </pre>
    </div>
  );
}

export function MockServerPanel({ backendId }: { backendId: string }) {
  const mock = useMockServer(backendId);

  return (
    <div className="flex flex-col gap-4">
      <Alert>
        <ServerCog />
        <AlertTitle>Mock this backend</AlertTitle>
        <AlertDescription>
          The app answers on the URL below using your documented response schemas — no install, nothing to start. Point a client at it to build against an endpoint before it ships.
        </AlertDescription>
      </Alert>

      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 rounded-lg border bg-muted/40 px-3 py-2 text-xs break-all">
          {mock.baseUrl}
        </code>
        <Button type="button" variant="outline" size="sm" onClick={() => void mock.copyBaseUrl()}>
          <Copy data-icon="inline-start" /> Copy
        </Button>
      </div>

      {mock.documented.length === 0 ? (
        <Alert>
          <AlertTitle>No documented responses yet</AlertTitle>
          <AlertDescription>
            The mock serves bodies generated from imported response schemas. Import an OpenAPI spec, or add response definitions to an endpoint, and they appear here.
          </AlertDescription>
        </Alert>
      ) : (
        <div className="flex min-h-0 flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {mock.filtered.length} of {mock.documented.length} endpoint{mock.documented.length === 1 ? "" : "s"} with documented responses
            </p>
          </div>
          <Input
            value={mock.query}
            onChange={(event) => mock.setQuery(event.target.value)}
            placeholder="Filter by path or method…"
            aria-label="Filter mock endpoints"
          />
          {/* Bounded so a large spec cannot grow the dialog past the viewport. */}
          <ul className="flex max-h-64 flex-col gap-1.5 overflow-y-auto pr-1">
            {mock.filtered.map((endpoint) => {
              const path = mock.pathFor(endpoint.url);
              return (
                <li key={endpoint.id} className="flex items-center justify-between gap-3 rounded-lg border p-2">
                  <span className="min-w-0 flex-1 truncate text-xs">
                    <Badge variant="secondary" className="mr-2 font-mono text-[0.65rem]">
                      {endpoint.method}
                    </Badge>
                    <span className="font-mono">{path}</span>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="shrink-0"
                    disabled={endpoint.method !== "GET"}
                    onClick={() => void mock.runProbe(path)}
                    aria-label={`Send a mock request to ${path}`}
                  >
                    <Play />
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <ProbeResult probe={mock.probe} />
    </div>
  );
}
