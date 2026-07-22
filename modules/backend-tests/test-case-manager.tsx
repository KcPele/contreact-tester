"use client";

import { FlaskConical } from "lucide-react";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { TestCaseEndpointSection } from "./test-case-endpoint-section";
import { useTestCaseManager } from "./test-case-manager-hook";

export function TestCaseManager({ backendId }: { backendId: string }) {
  const manager = useTestCaseManager(backendId);

  return (
    <section aria-labelledby="backend-tests-title" className="flex flex-col gap-4">
      <div>
        <h3 id="backend-tests-title" className="font-heading text-base font-semibold">
          Automated tests
        </h3>
        <p className="text-sm text-muted-foreground">
          Author reusable cases and assertions for each endpoint. Execution and reports are configured separately.
        </p>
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
        manager.endpoints.map((endpoint) => (
          <TestCaseEndpointSection
            key={endpoint.id}
            endpoint={endpoint}
            hasAuthentication={manager.hasAuthentication}
          />
        ))
      )}
    </section>
  );
}
