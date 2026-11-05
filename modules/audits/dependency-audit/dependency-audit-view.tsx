"use client";

import { PackageSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useDependencyAudit } from "../hooks/use-dependency-audit";
import { TextSourceField } from "@/components/shared/text-source-field";

export function DependencyAuditView() {
  const state = useDependencyAudit();
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><PackageSearch className="size-4 text-brass" /> Dependency vulnerabilities</CardTitle>
          <CardDescription>Checks every locked npm package against the OSV.dev database (GitHub advisories, CVEs). Works for Next.js, TanStack, React and Node backends.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Input value={state.name} onChange={(event) => state.setName(event.target.value)} placeholder="Project name (optional)" aria-label="Project name" />
          <TextSourceField
            source={state.source}
            accept=".json,.yaml,.yml,.lock,text/plain,application/json"
            label="Choose package-lock.json, pnpm-lock.yaml, yarn.lock or package.json"
            placeholder={"lockfileVersion: '9.0'\n\npackages:\n  next@15.0.0: …"}
          />
          <Button className="self-end" onClick={state.run} disabled={!state.canRun}>{state.running ? <Spinner /> : <PackageSearch />} Check dependencies</Button>
        </CardContent>
      </Card>
      <Card className="h-fit">
        <CardHeader><CardTitle>Good to know</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm text-muted-foreground">
          <p>Lockfiles give exact versions. A package.json alone is checked at the lowest version each range allows, so results are approximate.</p>
          <p>Only package names and versions are sent to OSV.dev — never your source.</p>
          <p>To run this on every push, create a <span className="font-medium text-foreground">Dependency audit</span> automation pointing at your lockfile&apos;s raw URL.</p>
        </CardContent>
      </Card>
    </div>
  );
}
