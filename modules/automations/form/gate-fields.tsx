"use client";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AUDIT_SEVERITIES } from "@/lib/audit/types";
import type { AutomationFormState } from "../hooks/use-automation-form";
import { FieldRow } from "./field-row";

/** Fail threshold shared by scan-type automations. */
export function GateFields({ state }: { state: AutomationFormState }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <FieldRow id="fail-on" label="Fail on severity" hint="Run fails when any finding is at or above this.">
        <Select value={state.form.failOn} onValueChange={(value) => state.set("failOn", value as typeof state.form.failOn)}>
          <SelectTrigger id="fail-on" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>{AUDIT_SEVERITIES.map((level) => <SelectItem key={level} value={level} className="capitalize">{level}</SelectItem>)}</SelectContent>
        </Select>
      </FieldRow>
      <FieldRow id="min-score" label="Minimum score" hint="0 disables the score gate.">
        <Input id="min-score" type="number" min={0} max={100} value={state.form.minScore} onChange={(event) => state.set("minScore", Number(event.target.value))} />
      </FieldRow>
    </div>
  );
}
