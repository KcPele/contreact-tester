"use client";

import { ListChecks, WandSparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import type { EndpointConfig } from "@/lib/endpoints/types";
import type { ApiTestCase } from "@/lib/testing/types";
import { useSuiteBulkActions } from "./test-suite-bulk-hook";
import { TestSuiteBulkResult } from "./test-suite-bulk-result";
import { TestSuiteCaseSelection } from "./test-suite-case-selection";
import { TestSuiteEndpointSelection } from "./test-suite-endpoint-selection";

export function TestSuiteBulkActions({
  endpoints,
  testCases,
  hasAuthentication,
}: {
  endpoints: EndpointConfig[];
  testCases: ApiTestCase[];
  hasAuthentication: boolean;
}) {
  const bulk = useSuiteBulkActions({ endpoints, testCases, hasAuthentication });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Bulk test management</CardTitle>
        <CardDescription>
          Generate baseline cases across endpoints and update selected case states.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {endpoints.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon"><ListChecks /></EmptyMedia>
              <EmptyTitle>No endpoints available</EmptyTitle>
              <EmptyDescription>Add or import endpoints before bulk generation.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <TestSuiteEndpointSelection
            endpoints={endpoints}
            selectedIds={bulk.selectedEndpointIds}
            onToggle={bulk.toggleEndpoint}
            onSelectAll={bulk.selectAllEndpoints}
            onClear={bulk.clearEndpoints}
          />
        )}

        <Separator />

        <TestSuiteCaseSelection
          testCases={testCases}
          selectedIds={bulk.selectedCaseIds}
          onToggle={bulk.toggleCase}
          onSelectAll={bulk.selectAllCases}
          onClear={bulk.clearCases}
        />

        {bulk.result ? <TestSuiteBulkResult result={bulk.result} /> : null}
      </CardContent>
      <CardFooter className="flex flex-wrap justify-end gap-2">
        <Button
          variant="outline"
          disabled={bulk.selectedCaseIds.length === 0}
          onClick={() => bulk.setSelectedCasesEnabled(true)}
        >
          Enable selected
        </Button>
        <Button
          variant="outline"
          disabled={bulk.selectedCaseIds.length === 0}
          onClick={() => bulk.setSelectedCasesEnabled(false)}
        >
          Disable selected
        </Button>
        <Button
          disabled={bulk.selectedEndpointIds.length === 0}
          onClick={bulk.generateSelected}
        >
          <WandSparkles data-icon="inline-start" />Generate selected
        </Button>
      </CardFooter>
    </Card>
  );
}
