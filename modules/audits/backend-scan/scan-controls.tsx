"use client";

import { Radar } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import type { BackendScanState } from "../hooks/use-backend-scan";

/** Backend choice, auth toggle, consent and the run button. */
export function ScanControls({ state }: { state: BackendScanState }) {
  return (
    <Card className="lg:sticky lg:top-20">
      <CardHeader><CardTitle>Run scan</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label>Backend</Label>
          <Select value={state.backendId} onValueChange={state.setBackendId}>
            <SelectTrigger className="w-full" aria-label="Backend"><SelectValue /></SelectTrigger>
            <SelectContent>
              {state.profiles.map((profile) => <SelectItem key={profile.id} value={profile.id}>{profile.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="truncate text-xs text-muted-foreground">{state.profile?.baseUrl || "No base URL set"}</p>
        </div>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>
            Scan as signed-in user
            <span className="block text-xs text-muted-foreground">Enables the authentication-bypass check.</span>
          </span>
          <Switch checked={state.withAuth} onCheckedChange={state.setWithAuth} />
        </label>
        <label className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/5 p-3 text-xs">
          <Checkbox className="mt-0.5" checked={state.authorized} onCheckedChange={(value) => state.setAuthorized(value === true)} />
          <span>I own these systems or have written permission to security-test them.</span>
        </label>
        <Button size="lg" onClick={state.scan} disabled={!state.canScan}>
          {state.scanning ? <Spinner /> : <Radar />} Scan {state.targets.length} target(s)
        </Button>
        <p className="text-xs text-muted-foreground">{state.checkIds.length} check(s) · at most 400 requests · results stay in this browser</p>
      </CardContent>
    </Card>
  );
}
