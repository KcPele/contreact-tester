"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { BackendScanState } from "../hooks/use-backend-scan";

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Endpoints from the backend profile plus free-form URLs. */
export function EndpointPicker({ state }: { state: BackendScanState }) {
  const all = state.endpoints.length > 0 && state.selectedIds.size === state.endpoints.length;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Targets</CardTitle>
        <CardDescription>
          {state.endpoints.length} endpoint(s) on <span className="font-medium">{state.profile?.name}</span>. Mutating methods are only probed with OPTIONS — nothing is created, changed or deleted.
        </CardDescription>
        {state.endpoints.length ? (
          <CardAction>
            <Button variant="ghost" size="sm" onClick={() => state.toggleAll(!all)}>{all ? "Clear" : "Select all"}</Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {state.endpoints.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            No endpoints saved for this backend. <Link className="underline" href="/backends">Import an OpenAPI spec</Link> or paste URLs below.
          </p>
        ) : (
          <ul className="max-h-80 divide-y overflow-y-auto rounded-lg border">
            {state.endpoints.map((endpoint) => (
              <li key={endpoint.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted/50">
                  <Checkbox checked={state.selectedIds.has(endpoint.id)} onCheckedChange={() => state.toggleEndpoint(endpoint.id)} />
                  <Badge variant="outline" className="w-16 justify-center font-mono">{endpoint.method}</Badge>
                  <span className="min-w-0 flex-1 truncate font-mono text-xs">{endpoint.url}</span>
                  {MUTATING.has(endpoint.method) ? <span className="hidden text-xs text-muted-foreground sm:inline">OPTIONS only</span> : null}
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="custom-targets">Additional URLs</Label>
          <Textarea
            id="custom-targets"
            value={state.customTargets}
            onChange={(event) => state.setCustomTargets(event.target.value)}
            placeholder={"GET https://api.example.com/v1/users?page=1\nhttps://api.example.com/health"}
            className="min-h-24 font-mono text-xs"
          />
          {state.invalidCustom.length ? <p className="text-xs text-destructive">Ignored: {state.invalidCustom.join(", ")}</p> : null}
        </div>
      </CardContent>
    </Card>
  );
}
