"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { AutomationFormState } from "../hooks/use-automation-form";
import { useScanTargetImport } from "../hooks/use-scan-target-import";
import { FieldRow } from "./field-row";
import { GateFields } from "./gate-fields";

/** Targets for a scheduled backend security scan. */
export function ScanFields({ state }: { state: AutomationFormState }) {
  const importer = useScanTargetImport((targets, subject) => {
    state.set("targets", targets);
    state.set("subject", subject);
  });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 rounded-lg border p-3">
        <p className="text-sm font-medium">Import endpoints from a backend</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select value={importer.backendId} onValueChange={importer.setBackendId}>
            <SelectTrigger className="w-full sm:flex-1" aria-label="Backend"><SelectValue /></SelectTrigger>
            <SelectContent>{importer.profiles.map((profile) => <SelectItem key={profile.id} value={profile.id}>{profile.name}</SelectItem>)}</SelectContent>
          </Select>
          <Button type="button" variant="outline" onClick={importer.importBackend}>Import</Button>
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <Switch checked={importer.withAuth} onCheckedChange={importer.setWithAuth} /> Store the current token with targets (expires — prefer public endpoints or long-lived keys)
        </label>
      </div>
      <FieldRow id="paste-targets" label="…or paste URLs" hint="One per line, optional method prefix.">
        <Textarea id="paste-targets" value={importer.pasted} onChange={(event) => importer.setPasted(event.target.value)} onBlur={() => importer.pasted && importer.importPasted()} className="min-h-20 font-mono text-xs" placeholder="GET https://api.example.com/v1/users" />
      </FieldRow>
      <p className="text-sm">
        <Badge variant="secondary">{state.form.targets.length}</Badge> target(s) selected{state.form.subject ? <> on <span className="font-mono text-xs">{state.form.subject}</span></> : null}
      </p>
      <GateFields state={state} />
    </div>
  );
}
