"use client";

// import { useState } from "react";
import { Bot, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
// import { evaluateModelPolicy } from "@/lib/ai/model-policy";
import { useAiSettingsStore } from "@/lib/stores/ai-settings-store";
// import { AiModelCard } from "./ai-model-card";
import { useAiModelCatalogue } from "./use-ai-model-catalogue";

export function AiRunnerSettings({ backendId }: { backendId: string }) {
  const backends = useAiSettingsStore((state) => state.backends);
  const updateSettings = useAiSettingsStore((state) => state.updateSettings);
  const settings = backends[backendId] ?? useAiSettingsStore.getState().settingsFor(backendId);
  const catalogue = useAiModelCatalogue();
  // Commented out – model selection is disabled for now; kimi-k2 is used by default.
  // const [search, setSearch] = useState("");
  // const eligible = useMemo(() => {
  //   const models = catalogue.data?.models ?? [];
  //   return evaluateModelPolicy(models, settings.task, {
  //     minOutputTokens: 1_024,
  //   }).eligible.filter((model) => {
  //     const query = search.trim().toLowerCase();
  //     return !query || `${model.name} ${model.id} ${model.authorId}`.toLowerCase().includes(query);
  //   });
  // }, [catalogue.data?.models, search, settings.task]);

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
            Choose a policy-compatible model. AI creates reviewable drafts; deterministic assertions remain the source of pass or fail.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => catalogue.refetch()}>
          <RefreshCw data-icon="inline-start" /> Refresh models
        </Button>
      </div>

      <Card>
        <CardHeader><CardTitle>Run policy</CardTitle></CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Field>
            <FieldLabel>AI task</FieldLabel>
            <Select value={settings.task} onValueChange={(task: "generation" | "agent") => updateSettings(backendId, { task })}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="generation">Generate test drafts</SelectItem>
                <SelectItem value="agent">Supervised test agent</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="ai-max-requests">Maximum requests</FieldLabel>
            <Input id="ai-max-requests" type="number" min={1} max={100} value={settings.maxRequests} onChange={(event) => updateSettings(backendId, { maxRequests: Number(event.target.value) })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="ai-max-tokens">Maximum tokens</FieldLabel>
            <Input id="ai-max-tokens" type="number" min={1000} max={1_000_000} step={1000} value={settings.maxTokens} onChange={(event) => updateSettings(backendId, { maxTokens: Number(event.target.value) })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="ai-max-cost">Maximum cost (USD)</FieldLabel>
            <Input id="ai-max-cost" type="number" min={0.01} max={100} step={0.01} value={settings.maxCostUsd} onChange={(event) => updateSettings(backendId, { maxCostUsd: Number(event.target.value) })} />
          </Field>
          <div className="flex flex-wrap gap-2 md:col-span-2 xl:col-span-4">
            <Badge variant="outline"><ShieldCheck /> Data collection denied</Badge>
            <Badge variant="outline"><ShieldCheck /> Zero-data-retention requested</Badge>
            <Badge variant="outline">Fallbacks policy-controlled</Badge>
          </div>
        </CardContent>
      </Card>

      {/* ── Model selection (commented out – kimi-k2 is the default) ─────────
      <div className="flex flex-col gap-3">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h3 className="font-heading font-semibold">Eligible models</h3>
            <p className="text-sm text-muted-foreground">
              Only models supporting strict structured output
              {settings.task === "agent" ? " and tools" : ""} are shown.
            </p>
          </div>
        </div>
        <Field>
          <FieldLabel>Model</FieldLabel>
          <Select
            value={settings.modelId ?? "moonshotai/kimi-k2"}
            onValueChange={(modelId: string) =>
              updateSettings(backendId, { modelId })
            }
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select a model" />
            </SelectTrigger>
            <SelectContent className="max-h-60">
              {(catalogue.data?.models ?? []).map((model) => (
                <SelectItem key={model.id} value={model.id}>
                  {model.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      ────────────────────────────────────────────────────────────────────── */}

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Sparkles className="size-4" /> AI test drafts</CardTitle></CardHeader>
        <CardContent className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">Generated cases will appear as drafts with model, prompt, cost, and approval provenance before anything can be saved or run.</p>
          <Button disabled title="The secure draft-generation route is being connected.">
            <Sparkles data-icon="inline-start" /> Generate drafts
          </Button>
        </CardContent>
      </Card>
    </section>
  );
}
