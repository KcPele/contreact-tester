"use client";

import { FileCode2, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { SPEC_RULE_CATALOGUE } from "@/lib/audit/spec/spec-audit";
import { useSpecAudit } from "../hooks/use-spec-audit";
import { TextSourceField } from "@/components/shared/text-source-field";

export function SpecAuditView() {
  const state = useSpecAudit();
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Link2 className="size-4 text-brass" /> From a URL</CardTitle>
            <CardDescription>Static review of the contract itself — no requests are sent to your API.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {state.backends.length ? (
              <Select value={state.url} onValueChange={state.setUrl}>
                <SelectTrigger className="w-full" aria-label="Backend spec"><SelectValue placeholder="Use a backend's imported spec" /></SelectTrigger>
                <SelectContent>{state.backends.map((backend) => <SelectItem key={backend.id} value={backend.url}>{backend.name} — {backend.url}</SelectItem>)}</SelectContent>
              </Select>
            ) : null}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input type="url" value={state.url} onChange={(event) => state.setUrl(event.target.value)} placeholder="https://api.example.com/openapi.json" className="flex-1 font-mono text-xs" aria-label="Spec URL" />
              <Button onClick={state.auditUrl} disabled={!state.url || state.running}>{state.running ? <Spinner /> : <FileCode2 />} Audit spec</Button>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>From a file or paste</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3">
            <TextSourceField source={state.source} accept=".json,application/json,text/plain" label="Choose an OpenAPI / Swagger JSON file" placeholder='{"openapi":"3.1.0", ...}' />
            <Button className="self-end" onClick={state.auditText} disabled={!state.source.text.trim() || state.running}>{state.running ? <Spinner /> : <FileCode2 />} Audit document</Button>
          </CardContent>
        </Card>
      </div>
      <Card className="h-fit">
        <CardHeader><CardTitle>Rules</CardTitle></CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-2 text-sm">
            {SPEC_RULE_CATALOGUE.map((rule) => <li key={rule.id} className="rounded-md border px-3 py-2">{rule.label}</li>)}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">Missing auth, secrets in query strings, unbounded inputs, mass assignment, undocumented errors, guessable ids and plain-HTTP servers.</p>
        </CardContent>
      </Card>
    </div>
  );
}
