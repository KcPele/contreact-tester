"use client";

import { Bot } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { useProjectManifestTransfer } from "../use-project-manifest-transfer";
import { AiAgentRunner } from "./ai-agent-runner";
import { AiContractDraftGenerator } from "./ai-contract-draft-generator";
import { AiDraftGenerator } from "./ai-draft-generator";
import { useAiModelCatalogue } from "./use-ai-model-catalogue";

export function AiRunnerSettings({ backendId }: { backendId: string }) {
  const catalogue = useAiModelCatalogue();
  const transfer = useProjectManifestTransfer(backendId);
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

      <AiDraftGenerator backendId={backendId} />

      <AiContractDraftGenerator />

      <AiAgentRunner backendId={backendId} buildManifest={transfer.buildManifest} />
    </section>
  );
}
