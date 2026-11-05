"use client";

import { AlertCircle, ChevronRight, Plus, WandSparkles } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { cn } from "@/lib/utils";
import { TestCaseCard } from "./test-case-card";
import { endpointDisplayName } from "./test-case-coverage";
import { TestCaseEditorDialog } from "./test-case-editor-dialog";
import { TestGenerationDialog } from "./test-generation-dialog";
import { useTestCaseEndpoint } from "./test-case-endpoint-hook";

/** One endpoint as a compact row that expands to show and author its cases. */
export function TestCaseEndpointSection({
  endpoint,
  hasAuthentication,
}: {
  endpoint: EndpointConfig;
  hasAuthentication: boolean;
}) {
  const authoring = useTestCaseEndpoint(endpoint);
  const name = endpointDisplayName(endpoint);
  const count = authoring.testCases.length;

  return (
    <Collapsible open={authoring.open} onOpenChange={authoring.setOpen} className="border-b last:border-b-0">
      <div className="flex items-center gap-2 px-3 py-2 sm:px-4">
        <CollapsibleTrigger className="group flex min-w-0 flex-1 items-center gap-2 rounded-md py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-90" />
          <Badge variant="outline" className="w-16 shrink-0 justify-center font-mono">{endpoint.method}</Badge>
          <span className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-2">
            <span className="truncate font-mono text-sm">{endpoint.url}</span>
            {name ? <span className="truncate text-xs text-muted-foreground">{name}</span> : null}
          </span>
        </CollapsibleTrigger>
        <span
          className={cn(
            "hidden shrink-0 text-xs tabular-nums sm:inline",
            count > 0 ? "text-foreground" : "text-muted-foreground"
          )}
        >
          {count > 0 ? `${count} ${count === 1 ? "case" : "cases"}` : "No tests"}
        </span>
        <Button variant="ghost" size="icon-xs" aria-label={`Generate cases for ${endpoint.method} ${endpoint.url}`} title="Generate cases" onClick={() => authoring.setGenerationOpen(true)}>
          <WandSparkles />
        </Button>
        <Button variant="ghost" size="icon-xs" aria-label={`Add a case for ${endpoint.method} ${endpoint.url}`} title="Add case" onClick={() => authoring.setAdding(true)}>
          <Plus />
        </Button>
      </div>

      <CollapsibleContent className="flex flex-col gap-3 px-3 pb-4 sm:px-4 sm:pl-10">
        {authoring.skipped.length > 0 ? (
          <Alert>
            <AlertCircle />
            <AlertTitle>Some recommendations were skipped</AlertTitle>
            <AlertDescription>
              <ul className="flex list-disc flex-col gap-1 pl-4">
                {authoring.skipped.map((item) => (
                  <li key={`${item.category ?? "general"}:${item.stableKey ?? item.reason}`}>
                    {item.reason}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}

        {count === 0 ? (
          <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <span>No cases yet. Generate a baseline from the endpoint&apos;s metadata or add your own.</span>
            <Button size="xs" onClick={() => authoring.setGenerationOpen(true)}>
              <WandSparkles data-icon="inline-start" />
              Generate cases
            </Button>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {authoring.testCases.map((testCase) => (
              <TestCaseCard key={testCase.id} testCase={testCase} />
            ))}
          </div>
        )}
      </CollapsibleContent>

      {authoring.adding ? (
        <TestCaseEditorDialog
          endpointId={endpoint.id}
          open
          onOpenChange={authoring.setAdding}
        />
      ) : null}
      {authoring.generationOpen ? (
        <TestGenerationDialog
          endpoint={endpoint}
          hasAuthentication={hasAuthentication}
          open
          onOpenChange={authoring.setGenerationOpen}
          onGenerate={authoring.applyGeneration}
        />
      ) : null}
    </Collapsible>
  );
}
