"use client";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import type { BackendScanState } from "../hooks/use-backend-scan";

export function CheckPicker({ state }: { state: BackendScanState }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Checks</CardTitle>
        <CardDescription>Active checks send extra, non-destructive probe requests. Passive checks only read the response.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2 sm:grid-cols-2">
        {state.catalogue.map((check) => (
          <label key={check.id} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/50">
            <Checkbox className="mt-0.5" checked={state.checkIds.includes(check.id)} onCheckedChange={() => state.toggleCheck(check.id)} />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="flex items-center gap-2 text-sm font-medium">
                {check.label}
                <Badge variant={check.active ? "secondary" : "outline"} className="text-[10px]">{check.active ? "active" : "passive"}</Badge>
              </span>
              <span className="text-xs text-muted-foreground">{check.description}</span>
            </span>
          </label>
        ))}
      </CardContent>
    </Card>
  );
}
