"use client";

import { Layers3, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useApiTestExecution } from "./hooks/use-api-test-execution";
import { TestSuiteBulkActions } from "./test-suite-bulk-actions";
import { TestSuiteCard } from "./test-suite-card";
import { TestSuiteEditorDialog } from "./test-suite-editor-dialog";
import { useSuiteManager } from "./test-suite-manager-hook";

export function SuiteManager({ backendId }: { backendId: string }) {
  const manager = useSuiteManager(backendId);
  const execution = useApiTestExecution(backendId);
  const headingId = `test-suites-${backendId}`;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <h3 id={headingId} className="font-heading text-base font-semibold">
            Test suites and bulk actions
          </h3>
          <p className="text-sm text-muted-foreground">
            Organize test order, stop behavior, generation, and case state for this backend.
          </p>
        </div>
        {execution.isRunning ? (
          <Button variant="destructive" size="sm" onClick={execution.cancelRun}>
            <X data-icon="inline-start" /> Cancel suite run
          </Button>
        ) : null}
      </div>

      <TestSuiteBulkActions
        endpoints={manager.endpoints}
        testCases={manager.testCases}
        hasAuthentication={manager.hasAuthentication}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="font-heading text-sm font-semibold">Suites</h4>
          <p className="text-sm text-muted-foreground">
            Cases execute in the order shown inside each suite.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={manager.testCases.length === 0}
          onClick={() => manager.setAdding(true)}
        >
          <Plus data-icon="inline-start" />Add suite
        </Button>
      </div>

      {manager.suites.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Layers3 /></EmptyMedia>
            <EmptyTitle>No test suites yet</EmptyTitle>
            <EmptyDescription>
              {manager.testCases.length === 0
                ? "Generate or add test cases before creating a suite."
                : "Create a suite to preserve an ordered group of test cases."}
            </EmptyDescription>
          </EmptyHeader>
          {manager.testCases.length > 0 ? (
            <EmptyContent>
              <Button size="sm" onClick={() => manager.setAdding(true)}>
                <Plus data-icon="inline-start" />Create first suite
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {manager.suites.map((suite) => (
            <TestSuiteCard
              key={suite.id}
              backendId={backendId}
              endpoints={manager.endpoints}
              testCases={manager.testCases}
              suite={suite}
              isRunning={execution.isRunning}
              onRun={() => {
                const casesById = new Map(
                  manager.testCases.map((testCase) => [testCase.id, testCase])
                );
                execution.runCases({
                  name: suite.name,
                  suiteId: suite.id,
                  stopOnFailure: suite.stopOnFailure,
                  testCases: suite.testCaseIds.flatMap(
                    (id) => casesById.get(id) ?? []
                  ),
                });
              }}
            />
          ))}
        </div>
      )}

      {manager.adding ? (
        <TestSuiteEditorDialog
          backendId={backendId}
          endpoints={manager.endpoints}
          testCases={manager.testCases}
          onOpenChange={manager.setAdding}
        />
      ) : null}
    </section>
  );
}
