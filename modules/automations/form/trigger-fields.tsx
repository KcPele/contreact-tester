"use client";

import { GitBranch, Timer } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { AutomationFormState } from "../hooks/use-automation-form";
import { INTERVAL_OPTIONS } from "../utils/type-icons";
import { FieldRow } from "./field-row";

/** Schedule and GitHub push triggers. */
export function TriggerFields({ state }: { state: AutomationFormState }) {
  const { form, set } = state;
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-lg border p-3">
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          <span className="flex items-center gap-2"><Timer className="size-4 text-brass" /> Run on a schedule</span>
          <Switch checked={form.scheduleEnabled} onCheckedChange={(value) => set("scheduleEnabled", value)} />
        </label>
        {form.scheduleEnabled ? (
          <div className="mt-3">
            <Select value={String(form.intervalMinutes)} onValueChange={(value) => set("intervalMinutes", Number(value))}>
              <SelectTrigger className="w-full" aria-label="Interval"><SelectValue /></SelectTrigger>
              <SelectContent>{INTERVAL_OPTIONS.map((option) => <SelectItem key={option.value} value={String(option.value)}>{option.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        ) : null}
      </div>
      <div className="rounded-lg border p-3">
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          <span className="flex items-center gap-2"><GitBranch className="size-4 text-brass" /> Run on GitHub push</span>
          <Switch checked={form.githubEnabled} onCheckedChange={(value) => set("githubEnabled", value)} />
        </label>
        {form.githubEnabled ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <FieldRow id="gh-repo" label="Repository (optional)" hint="owner/name — other repos are ignored.">
              <Input id="gh-repo" value={form.repository} onChange={(event) => set("repository", event.target.value)} placeholder="acme/api" />
            </FieldRow>
            <FieldRow id="gh-branches" label="Branches" hint="Comma separated; globs like release/* work. Blank = all.">
              <Input id="gh-branches" value={form.branches} onChange={(event) => set("branches", event.target.value)} />
            </FieldRow>
            <p className="text-xs text-muted-foreground sm:col-span-2">After saving, open the automation to copy the webhook URL and secret, or a ready-made GitHub Actions workflow.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
