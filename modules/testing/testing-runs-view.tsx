"use client";

import { TestReportsPanel } from "@/modules/backend-tests/test-reports-panel";
import { useApiTestExecution } from "@/modules/backend-tests/hooks/use-api-test-execution";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TestingQualityDashboard } from "./testing-quality-dashboard";

export function TestingRunsView({ backendId }: { backendId: string }) {
  const execution = useApiTestExecution(backendId);
  return (
    <Tabs defaultValue="history" className="flex flex-col gap-5">
      <TabsList className="w-full sm:w-fit">
        <TabsTrigger value="history">Run history</TabsTrigger>
        <TabsTrigger value="quality">Quality</TabsTrigger>
      </TabsList>
      <TabsContent value="history">
        <TestReportsPanel
          backendId={backendId}
          onRerunRun={execution.rerunRun}
          onRerunCase={(run, result) => execution.rerunCase(run, result.testCaseId)}
        />
      </TabsContent>
      <TabsContent value="quality">
        <TestingQualityDashboard backendId={backendId} />
      </TabsContent>
    </Tabs>
  );
}
