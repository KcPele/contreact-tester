"use client";

import { FlaskConical, ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { AssertionBulkDialog } from "./assertion-bulk-dialog";
import { TestCaseEndpointSection } from "./test-case-endpoint-section";
import { TestCaseToolbar } from "./test-case-toolbar";
import { useTestCaseManager } from "./test-case-manager-hook";

export function TestCaseManager({ backendId }: { backendId: string }) {
  const manager = useTestCaseManager(backendId);

  return (
    <section aria-labelledby="backend-tests-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="backend-tests-title" className="font-heading text-base font-semibold">
            Automated tests
          </h3>
          <p className="text-sm text-muted-foreground">
            Author reusable cases and assertions for each endpoint. Execution and reports are configured separately.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={manager.testCases.length === 0}
          onClick={() => manager.setBulkOpen(true)}
        >
          <ListChecks data-icon="inline-start" />
          Bulk assertions
        </Button>
      </div>

      {manager.endpoints.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon"><FlaskConical /></EmptyMedia>
            <EmptyTitle>No endpoints to test</EmptyTitle>
            <EmptyDescription>Add or import an endpoint before authoring tests.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <TestCaseToolbar
            query={manager.filter.query}
            onQuery={manager.filter.setQuery}
            method={manager.filter.method}
            onMethod={manager.filter.setMethod}
            coverage={manager.coverage}
            onCoverage={manager.setCoverage}
            shown={manager.visible.length}
            total={manager.endpoints.length}
            covered={manager.covered}
            cases={manager.testCases.length}
          />
          <div className="max-h-[70vh] overflow-y-auto overscroll-contain rounded-xl border bg-card">
            {manager.visible.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">No endpoints match these filters.</p>
            ) : (
              manager.visible.map((endpoint) => (
                <TestCaseEndpointSection
                  key={endpoint.id}
                  endpoint={endpoint}
                  hasAuthentication={manager.hasAuthentication}
                />
              ))
            )}
          </div>
        </>
      )}

      <AssertionBulkDialog
        cases={manager.testCases}
        open={manager.bulkOpen}
        onOpenChange={manager.setBulkOpen}
      />
    </section>
  );
}
