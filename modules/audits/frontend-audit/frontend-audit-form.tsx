"use client";

import { Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useFrontendAudit } from "../hooks/use-frontend-audit";

export function FrontendAuditForm() {
  const state = useFrontendAudit();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Audit a deployed site</CardTitle>
        <CardDescription>Works with Next.js, TanStack Start, Remix, Nuxt, Astro, SvelteKit, Vite and CRA apps.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); if (state.canRun) state.run(); }}>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input type="url" value={state.url} onChange={(event) => state.setUrl(event.target.value)} placeholder="https://app.example.com" aria-label="Site URL" className="flex-1" />
            <Button type="submit" disabled={!state.canRun}>{state.running ? <Spinner /> : <Globe />} Audit site</Button>
          </div>
          <label className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/5 p-3 text-xs">
            <Checkbox className="mt-0.5" checked={state.authorized} onCheckedChange={(value) => state.setAuthorized(value === true)} />
            <span>I own this site or have permission to test it. The audit fetches the page, up to six script bundles, their source maps and a handful of well-known files (.env, .git/HEAD).</span>
          </label>
        </form>
      </CardContent>
    </Card>
  );
}
