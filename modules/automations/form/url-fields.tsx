"use client";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { AutomationFormState } from "../hooks/use-automation-form";
import { FieldRow } from "./field-row";
import { GateFields } from "./gate-fields";

const GATED = new Set(["frontend-audit", "spec-audit", "dependency-audit"]);
const URL_LABEL: Partial<Record<string, string>> = { "frontend-audit": "Site URL", "spec-audit": "OpenAPI document URL", "dependency-audit": "Lockfile URL" };
const URL_PLACEHOLDER: Partial<Record<string, string>> = {
  "spec-audit": "https://api.example.com/openapi.json",
  "dependency-audit": "https://raw.githubusercontent.com/acme/app/main/pnpm-lock.yaml",
};
const URL_HINT: Partial<Record<string, string>> = {
  "dependency-audit": "package-lock.json, pnpm-lock.yaml, yarn.lock or package.json. Private repos need a URL your server can read.",
};

/** Fields for URL-based automations: frontend audit, uptime, header watch. */
export function UrlFields({ state }: { state: AutomationFormState }) {
  const { form, set } = state;
  return (
    <div className="flex flex-col gap-4">
      <FieldRow id="target-url" label={URL_LABEL[form.type] ?? "URL"} hint={URL_HINT[form.type]}>
        <Input id="target-url" type="url" value={form.url} onChange={(event) => set("url", event.target.value)} placeholder={URL_PLACEHOLDER[form.type] ?? "https://app.example.com"} />
      </FieldRow>
      {GATED.has(form.type) ? <GateFields state={state} /> : null}
      {form.type === "uptime" ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <FieldRow id="uptime-method" label="Method">
            <Select value={form.method} onValueChange={(value) => set("method", value as "GET" | "HEAD")}>
              <SelectTrigger id="uptime-method" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="GET">GET</SelectItem><SelectItem value="HEAD">HEAD</SelectItem></SelectContent>
            </Select>
          </FieldRow>
          <FieldRow id="uptime-status" label="Expected status">
            <Input id="uptime-status" type="number" value={form.expectStatus} onChange={(event) => set("expectStatus", Number(event.target.value))} />
          </FieldRow>
          <FieldRow id="uptime-latency" label="Max latency (ms)">
            <Input id="uptime-latency" type="number" value={form.maxLatencyMs} onChange={(event) => set("maxLatencyMs", Number(event.target.value))} />
          </FieldRow>
          <div className="sm:col-span-3">
            <FieldRow id="uptime-contains" label="Body must contain (optional)">
              <Input id="uptime-contains" value={form.contains} onChange={(event) => set("contains", event.target.value)} placeholder='"status":"ok"' />
            </FieldRow>
          </div>
        </div>
      ) : null}
      {form.type === "header-watch" ? (
        <FieldRow id="watch-headers" label="Headers to watch" hint="The first run records a baseline; later runs fail when any value changes.">
          <Textarea id="watch-headers" value={form.headers} onChange={(event) => set("headers", event.target.value)} className="font-mono text-xs" />
        </FieldRow>
      ) : null}
    </div>
  );
}
