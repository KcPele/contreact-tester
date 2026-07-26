"use client";

import { X } from "lucide-react";
import { DataDrivenTestingManager } from "@/modules/backend-tests/data-driven-testing-manager";
import { useApiTestExecution } from "@/modules/backend-tests/hooks/use-api-test-execution";
import { SuiteManager } from "@/modules/backend-tests/test-suite-manager";
import { TestWorkflowManager } from "@/modules/backend-tests/test-workflow-manager";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";

export function TestingSuitesView({ backendId }: { backendId: string }) {
  const execution = useApiTestExecution(backendId);
  return (
    <Tabs defaultValue="suites" className="flex flex-col gap-5">
      <TabsList className="w-full sm:w-fit">
        <TabsTrigger value="suites">Suites & bulk</TabsTrigger>
        <TabsTrigger value="data">Environments & data</TabsTrigger>
      </TabsList>
      <TabsContent value="suites">
        <div className="flex flex-col gap-8">
          {execution.isRunning ? (
            <Button
              type="button"
              variant="destructive"
              className="self-start"
              onClick={execution.cancelRun}
            >
              <X data-icon="inline-start" /> Cancel active run
            </Button>
          ) : null}
          <SuiteManager backendId={backendId} execution={execution} />
          <TestWorkflowManager backendId={backendId} execution={execution} />
        </div>
      </TabsContent>
      <TabsContent value="data">
        <DataDrivenTestingManager backendId={backendId} />
      </TabsContent>
    </Tabs>
  );
}
