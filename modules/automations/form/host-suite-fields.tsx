"use client";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuthStore } from "@/lib/stores/auth-store";
import type { AutomationFormState } from "../hooks/use-automation-form";
import { FieldRow } from "./field-row";

export function SslFields({ state }: { state: AutomationFormState }) {
  const { form, set } = state;
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="sm:col-span-3">
        <FieldRow id="ssl-host" label="Host"><Input id="ssl-host" value={form.host} onChange={(event) => set("host", event.target.value)} placeholder="api.example.com" /></FieldRow>
      </div>
      <FieldRow id="ssl-port" label="Port"><Input id="ssl-port" type="number" value={form.port} onChange={(event) => set("port", Number(event.target.value))} /></FieldRow>
      <FieldRow id="ssl-warn" label="Warn days before expiry"><Input id="ssl-warn" type="number" value={form.warnDays} onChange={(event) => set("warnDays", Number(event.target.value))} /></FieldRow>
    </div>
  );
}

export function SuiteFields({ state }: { state: AutomationFormState }) {
  const profiles = useAuthStore((store) => store.profiles);
  const { form, set } = state;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <FieldRow id="suite-backend" label="Backend" hint="Uses the project synced from the Testing workspace.">
        <Select value={form.backendId} onValueChange={(value) => set("backendId", value)}>
          <SelectTrigger id="suite-backend" className="w-full"><SelectValue placeholder="Choose a backend" /></SelectTrigger>
          <SelectContent>{Object.values(profiles).map((profile) => <SelectItem key={profile.id} value={profile.id}>{profile.name}</SelectItem>)}</SelectContent>
        </Select>
      </FieldRow>
      <FieldRow id="suite-id" label="Suite id (optional)" hint="Blank runs every case.">
        <Input id="suite-id" value={form.suiteId} onChange={(event) => set("suiteId", event.target.value)} />
      </FieldRow>
    </div>
  );
}
