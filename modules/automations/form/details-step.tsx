"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { AUTOMATION_TYPE_META } from "@/lib/automations/types";
import type { AutomationFormState } from "../hooks/use-automation-form";
import { FieldRow } from "./field-row";
import { SslFields, SuiteFields } from "./host-suite-fields";
import { NotifyFields } from "./notify-fields";
import { ScanFields } from "./scan-fields";
import { TriggerFields } from "./trigger-fields";
import { UrlFields } from "./url-fields";

function ConfigFields({ state }: { state: AutomationFormState }) {
  switch (state.form.type) {
    case "security-scan":
      return <ScanFields state={state} />;
    case "ssl-expiry":
      return <SslFields state={state} />;
    case "test-suite":
      return <SuiteFields state={state} />;
    default:
      return <UrlFields state={state} />;
  }
}

/** Name, target, triggers, notifications and consent. */
export function DetailsStep({ state }: { state: AutomationFormState }) {
  return (
    <div className="flex flex-col gap-5">
      <FieldRow id="automation-name" label="Name">
        <Input id="automation-name" value={state.form.name} onChange={(event) => state.set("name", event.target.value)} placeholder={AUTOMATION_TYPE_META[state.form.type].label} autoFocus />
      </FieldRow>
      <ConfigFields state={state} />
      <Separator />
      <TriggerFields state={state} />
      <NotifyFields state={state} />
      <label className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/5 p-3 text-xs">
        <Checkbox className="mt-0.5" checked={state.form.authorized} onCheckedChange={(value) => state.set("authorized", value === true)} />
        <span>I own these systems or have permission to test them on a recurring basis.</span>
      </label>
    </div>
  );
}
