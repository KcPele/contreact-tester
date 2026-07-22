"use client";

import { TestReportsPanel } from "@/components/backend-tests/test-reports-panel";
import { useApiTestExecution } from "@/components/backend-tests/hooks/use-api-test-execution";

export function TestingRunsView({ backendId }: { backendId: string }) {
  const execution = useApiTestExecution(backendId);
  return (
    <TestReportsPanel
      backendId={backendId}
      onRerunRun={execution.rerunRun}
      onRerunCase={(run, result) => execution.rerunCase(run, result.testCaseId)}
    />
  );
}
