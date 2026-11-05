"use client";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AutomationFormState } from "../hooks/use-automation-form";
import { FieldRow } from "./field-row";

export function NotifyFields({ state }: { state: AutomationFormState }) {
  const { form, set } = state;
  return (
    <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
      <FieldRow id="notify-url" label="Webhook (Slack, Discord, Teams…)" hint="Optional, must be https.">
        <Input id="notify-url" type="url" value={form.webhookUrl} onChange={(event) => set("webhookUrl", event.target.value)} placeholder="https://hooks.slack.com/services/…" />
      </FieldRow>
      <FieldRow id="notify-on" label="Notify">
        <Select value={form.notifyOn} onValueChange={(value) => set("notifyOn", value as typeof form.notifyOn)}>
          <SelectTrigger id="notify-on" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="on-failure">On failure</SelectItem>
            <SelectItem value="on-change">When status changes</SelectItem>
            <SelectItem value="always">Every run</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>
    </div>
  );
}
