"use client";

import Link from "next/link";
import { useMemo } from "react";
import { FlaskConical, Play, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { useApiTestExecution } from "@/components/backend-tests/hooks/use-api-test-execution";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";

export function TestRunnerPanel({ backendId }: { backendId: string }) {
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const endpoints = useEndpointsStore((state) => state.endpoints);
  const testCases = useApiTestsStore((state) => state.testCases);
  const execution = useApiTestExecution(backendId);
  const backendEndpoints = useMemo(
    () => endpoints.filter(
      (endpoint) => (endpoint.backendId ?? defaultProfileId) === backendId
    ),
    [backendId, defaultProfileId, endpoints]
  );
  const endpointIds = useMemo(
    () => new Set(backendEndpoints.map((endpoint) => endpoint.id)),
    [backendEndpoints]
  );
  const enabledCases = testCases.filter(
    (testCase) => testCase.enabled && endpointIds.has(testCase.endpointId)
  );
  const activeCase = enabledCases.find(
    (testCase) => testCase.id === execution.progress.currentTestCaseId
  );

  if (enabledCases.length === 0) {
    return (
      <Empty className="border bg-card">
        <EmptyHeader>
          <EmptyMedia variant="icon"><FlaskConical /></EmptyMedia>
          <EmptyTitle>No enabled tests to run</EmptyTitle>
          <EmptyDescription>
            Generate or add endpoint tests below, then return here to execute them.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:p-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-heading text-lg font-semibold">Run tests</h2>
          <p className="text-sm text-muted-foreground">
            Execute one case, one endpoint, or every enabled case sequentially.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href={`/testing/${backendId}/runs`}>View reports</Link>
          </Button>
          {execution.isRunning ? (
            <Button variant="destructive" onClick={execution.cancelRun}>
              <X data-icon="inline-start" /> Cancel run
            </Button>
          ) : (
            <Button
              onClick={() => execution.runCases({
                name: "All enabled API tests",
                testCases: enabledCases,
              })}
            >
              <Play data-icon="inline-start" /> Run all ({enabledCases.length})
            </Button>
          )}
        </div>
      </div>

      {execution.isRunning ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-sm" aria-live="polite">
          <Spinner />
          <span className="font-medium">
            {activeCase ? `Running ${activeCase.name}` : "Preparing the next test"}
          </span>
          <span className="text-muted-foreground">
            {execution.progress.completed}/{execution.progress.total || enabledCases.length} complete
            {execution.progress.attempt && execution.progress.attempt > 1
              ? ` · attempt ${execution.progress.attempt}`
              : ""}
          </span>
        </div>
      ) : null}

      <div className="grid gap-3 xl:grid-cols-2">
        {backendEndpoints.map((endpoint) => {
          const cases = enabledCases.filter(
            (testCase) => testCase.endpointId === endpoint.id
          );
          if (cases.length === 0) return null;
          return (
            <Card key={endpoint.id} size="sm">
              <CardHeader>
                <CardTitle className="flex min-w-0 items-center gap-2">
                  <Badge variant="outline" className="font-mono">{endpoint.method}</Badge>
                  <span className="truncate">{endpoint.name}</span>
                </CardTitle>
                <Button
                  variant="outline"
                  size="xs"
                  disabled={execution.isRunning}
                  onClick={() => execution.runCases({
                    name: `${endpoint.name} tests`,
                    testCases: cases,
                  })}
                >
                  <Play data-icon="inline-start" /> Run endpoint
                </Button>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                {cases.map((testCase) => (
                  <div
                    key={testCase.id}
                    className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{testCase.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {testCase.requestVariant} · {testCase.assertions.filter((item) => item.enabled).length} assertions
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Run ${testCase.name}`}
                      disabled={execution.isRunning}
                      onClick={() => execution.runCases({
                        name: testCase.name,
                        testCases: [testCase],
                      })}
                    >
                      <Play />
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
