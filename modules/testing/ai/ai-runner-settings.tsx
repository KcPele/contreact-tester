"use client";

import { Bot, ShieldCheck } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { NumberInput } from "@/components/ui/number-input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAiSettingsStore } from "@/lib/stores/ai-settings-store";
import { AiDraftGenerator } from "./ai-draft-generator";
import { useAiModelCatalogue } from "./use-ai-model-catalogue";

export function AiRunnerSettings({ backendId }: { backendId: string }) {
  const backends = useAiSettingsStore((state) => state.backends);
  const updateSettings = useAiSettingsStore((state) => state.updateSettings);
  const settings = backends[backendId] ?? useAiSettingsStore.getState().settingsFor(backendId);
  const catalogue = useAiModelCatalogue();
  if (catalogue.isLoading) {
    return <Skeleton className="min-h-[28rem] rounded-xl" />;
  }

  if (catalogue.isError) {
    return (
      <Alert variant="destructive">
        <Bot />
        <AlertTitle>AI catalogue unavailable</AlertTitle>
        <AlertDescription>{catalogue.error.message}</AlertDescription>
      </Alert>
    );
  }

  if (!catalogue.data?.configured) {
    return (
      <Alert>
        <Bot />
        <AlertTitle>Connect OpenRouter on the server</AlertTitle>
        <AlertDescription>
          Set <code>OPENROUTER_API_KEY</code> and <code>OPENROUTER_APP_URL</code>, then restart the app. Keys are never sent to the browser or stored with tests.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <section className="flex flex-col gap-5" aria-labelledby="ai-runner-title">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <p className="text-sm text-muted-foreground">OpenRouter automation</p>
          <h2 id="ai-runner-title" className="font-heading text-xl font-semibold">AI Runner</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            The server-configured model creates reviewable drafts; deterministic assertions remain the source of pass or fail.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle>Run policy</CardTitle></CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Field>
            <FieldLabel>AI task</FieldLabel>
            <Select value={settings.task} onValueChange={(task: "generation" | "agent") => updateSettings(backendId, { task })}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="generation">Generate test drafts</SelectItem>
                  <SelectItem value="agent">Supervised test agent</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="ai-max-requests">Maximum requests</FieldLabel>
            <NumberInput id="ai-max-requests" min={1} max={100} value={settings.maxRequests} onValueChange={(v) => updateSettings(backendId, { maxRequests: v ?? 1 })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="ai-max-tokens">Maximum tokens</FieldLabel>
            <NumberInput id="ai-max-tokens" min={1000} max={1_000_000} step={1000} value={settings.maxTokens} onValueChange={(v) => updateSettings(backendId, { maxTokens: v ?? 1000 })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="ai-max-cost">Maximum cost (USD)</FieldLabel>
            <NumberInput id="ai-max-cost" min={0.01} max={100} step={0.01} value={settings.maxCostUsd} onValueChange={(v) => updateSettings(backendId, { maxCostUsd: v ?? 0.01 })} />
          </Field>
          <div className="flex flex-wrap gap-2 md:col-span-2 xl:col-span-4">
            <Badge variant="outline"><ShieldCheck /> Data collection denied</Badge>
            <Badge variant="outline"><ShieldCheck /> Zero-data-retention requested</Badge>
            <Badge variant="outline">Fallbacks policy-controlled</Badge>
          </div>
        </CardContent>
      </Card>

      <AiDraftGenerator backendId={backendId} />
    </section>
  );
}
