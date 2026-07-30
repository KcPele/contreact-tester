"use client";

import { useMutation } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useAccount, useChainId } from "wagmi";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { useTestingDataStore } from "@/lib/stores/testing-data-store";
import { useTestRunsStore } from "@/lib/stores/test-runs-store";
import { useTestWorkflowsStore } from "@/lib/stores/test-workflows-store";
import { buildDataDrivenIterations } from "@/lib/testing/data-driven-adapter";
import type { TestProgressEvent } from "@/lib/testing/progress";
import { runTestBatch } from "@/lib/testing/runner";
import type { ApiTestCase, ApiTestRun, ApiTestEnvironment } from "@/lib/testing/types";
import type { ApiTestWorkflowDefinition } from "@/lib/testing/workflow-definitions";
import { runTestWorkflow } from "@/lib/testing/workflow";
import { useContractTestsStore } from "@/lib/stores/contract-tests-store";
import { useWorkflowContractExecutor } from "./use-workflow-contract-executor";
import {
  buildWorkflowPlan,
  materializeWorkflowExecution,
} from "@/lib/testing/workflow-plan";
import { createApiTestRequestExecutor } from "./api-test-request-executor";

export type RunCasesRequest = {
  name: string;
  testCases: ApiTestCase[];
  suiteId?: string;
  stopOnFailure?: boolean;
};

type ExecutionRequest =
  | { kind: "cases"; request: RunCasesRequest }
  | { kind: "workflow"; workflow: ApiTestWorkflowDefinition };

type MaterializedCases = {
  testCases: ApiTestCase[];
  endpoints: Map<string, EndpointConfig>;
  redactionValues: string[];
};

function usesDataTemplate(testCase: ApiTestCase, endpoint: EndpointConfig) {
  return /\{\{\s*(env|data|secret)\./.test(JSON.stringify([testCase, endpoint]));
}

function runtimeSecrets(
  environment: ApiTestEnvironment | undefined,
  backendToken: string | null
): Record<string, string> {
  return Object.fromEntries(environment?.secretReferences.flatMap((reference) =>
    reference.source === "backend-token" && backendToken
      ? [[reference.reference, backendToken]]
      : []
  ) ?? []);
}

function materializeCases(
  backendId: string,
  testCases: ApiTestCase[],
  endpoints: EndpointConfig[],
  defaultProfileId: string,
  backendToken: string | null
): MaterializedCases {
  const data = useTestingDataStore.getState();
  const environment = data.environments.find(
    (candidate) => candidate.id === data.activeEnvironmentIds[backendId]
      && candidate.backendId === backendId
  );
  const resolvedEndpoints = new Map<string, EndpointConfig>();
  const resolvedCases: ApiTestCase[] = [];
  const redactionValues = new Set<string>();

  for (const testCase of testCases) {
    const endpoint = endpoints.find((candidate) => candidate.id === testCase.endpointId);
    if (!endpoint) throw new Error(`Endpoint for “${testCase.name}” no longer exists.`);
    if ((endpoint.backendId ?? defaultProfileId) !== backendId) {
      throw new Error(`Test “${testCase.name}” belongs to another backend.`);
    }
    if (!environment) {
      if (usesDataTemplate(testCase, endpoint)) {
        throw new Error(`Choose an active environment before running “${testCase.name}”.`);
      }
      resolvedCases.push(testCase);
      resolvedEndpoints.set(testCase.id, endpoint);
      continue;
    }
    const result = buildDataDrivenIterations({
      backendId,
      testCase,
      endpoint,
      environment,
      runtimeSecrets: runtimeSecrets(environment, backendToken),
    });
    if (!result.ok) throw new Error(result.errors.map((error) => error.message).join("; "));
    const iteration = result.iterations[0];
    if (!iteration) throw new Error(`No enabled data iteration exists for “${testCase.name}”.`);
    resolvedCases.push(iteration.testCase);
    resolvedEndpoints.set(iteration.testCase.id, iteration.endpoint);
    result.redactionValues.forEach((value) => redactionValues.add(value));
  }
  return { testCases: resolvedCases, endpoints: resolvedEndpoints, redactionValues: [...redactionValues] };
}

function executionOptions(
  controller: AbortController,
  profileToken: string | null,
  redactionValues: string[],
  onProgress: (event: TestProgressEvent) => void
) {
  return {
    timeoutMs: 30_000,
    signal: controller.signal,
    retry: { maxAttempts: 2, retryStatuses: [429, 503], delayMs: 250 },
    onProgress,
    evidence: {
      secretValues: [...(profileToken ? [profileToken] : []), ...redactionValues],
    },
  };
}

export function useApiTestExecution(backendId: string) {
  const { address } = useAccount();
  const chainId = useChainId();
  const recordRun = useTestRunsStore((state) => state.startRun);
  // Writes stay off for workflow runs; a contract write belongs to an explicit
  // contract run with its own opt-in, not to a backend suite.
  const contractExecutor = useWorkflowContractExecutor(false);
  const controllerRef = useRef<AbortController | undefined>(undefined);
  const [progressEvents, setProgressEvents] = useState<TestProgressEvent[]>([]);
  const appendProgress = (event: TestProgressEvent) => {
    setProgressEvents((current) => [...current, event]);
  };

  const mutation = useMutation({
    mutationFn: async (input: ExecutionRequest) => {
      const controller = new AbortController();
      controllerRef.current = controller;
      setProgressEvents([]);
      const auth = useAuthStore.getState();
      const profile = auth.profiles[backendId];
      if (!profile) throw new Error("The backend profile no longer exists.");
      const endpoints = useEndpointsStore.getState().endpoints;

      if (input.kind === "cases") {
        const materialized = materializeCases(
          backendId,
          input.request.testCases,
          endpoints,
          auth.defaultProfileId,
          profile.token
        );
        const execute = createApiTestRequestExecutor({
          backendId,
          address,
          chainId,
          profile,
          source: (testCase) => {
            const endpoint = materialized.endpoints.get(testCase.id);
            if (!endpoint) throw new Error("The test endpoint no longer exists.");
            return { testCase, endpoint };
          },
        });
        return runTestBatch(
          {
            backendId,
            name: input.request.name,
            trigger: "manual",
            testCases: materialized.testCases,
            stopOnFailure: input.request.stopOnFailure ?? false,
            suiteId: input.request.suiteId,
          },
          execute,
          undefined,
          executionOptions(controller, profile.token, materialized.redactionValues, appendProgress)
        );
      }

      const data = useTestingDataStore.getState();
      const environmentId = input.workflow.environmentId ?? data.activeEnvironmentIds[backendId];
      const environment = data.environments.find((item) => item.id === environmentId);
      const plan = buildWorkflowPlan({
        backendId,
        defaultBackendId: auth.defaultProfileId,
        workflow: input.workflow,
        testCases: useApiTestsStore.getState().testCases,
        endpoints,
        environments: data.environments,
        dataTables: data.dataTables,
        activeEnvironmentId: data.activeEnvironmentIds[backendId],
        runtimeSecrets: runtimeSecrets(environment, profile.token),
        contractTestCases: useContractTestsStore.getState().testCases,
      });
      if (!plan.ok) throw new Error(plan.errors.join("; "));
      const descriptors = new Map(plan.executions.map((item) => [item.id, item]));
      const execute = createApiTestRequestExecutor({
        backendId,
        address,
        chainId,
        profile,
        source: (_testCase, context) => {
          const descriptor = context.executionId
            ? descriptors.get(context.executionId)
            : undefined;
          if (!descriptor) throw new Error("The workflow execution reference is stale.");
          const resolved = materializeWorkflowExecution(descriptor, context.variables);
          if (!resolved.ok) throw new Error(resolved.errors.join("; "));
          return resolved;
        },
      });
      const outcome = await runTestWorkflow(
        plan.input,
        execute,
        undefined,
        {
          ...executionOptions(controller, profile.token, plan.redactionValues, appendProgress),
          // Present only when the workspace has contracts; a purely HTTP
          // workflow never needs a chain or a wallet.
          ...(contractExecutor ? { executeContract: contractExecutor() } : {}),
        }
      );
      return outcome.run;
    },
    onSuccess: (run) => {
      recordRun(run);
      if (run.status === "canceled") toast.info(`${run.name} was canceled`);
      else if (run.status === "passed") toast.success(`${run.name}: ${run.passed}/${run.total} passed`);
      else toast.error(`${run.name}: ${run.failed + run.errors} failed or errored`);
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => { controllerRef.current = undefined; },
  });

  const allCases = useApiTestsStore((state) => state.testCases);

  function runCases(request: RunCasesRequest) {
    if (request.testCases.length === 0) {
      toast.error("There are no matching test cases to run.");
      return;
    }
    mutation.mutate({ kind: "cases", request });
  }

  function runWorkflow(workflow: ApiTestWorkflowDefinition) {
    if (workflow.steps.length === 0) {
      toast.error("Add at least one workflow step before running it.");
      return;
    }
    mutation.mutate({ kind: "workflow", workflow });
  }

  function rerunRun(run: ApiTestRun) {
    if (run.workflowId) {
      const workflow = useTestWorkflowsStore.getState().workflows.find(
        (item) => item.id === run.workflowId && item.backendId === backendId
      );
      if (!workflow) return void toast.error("The original workflow no longer exists.");
      runWorkflow(workflow);
      return;
    }
    const ids = new Set(run.results.map((result) => result.testCaseId));
    runCases({ name: `${run.name} re-run`, testCases: allCases.filter((item) => ids.has(item.id)), suiteId: run.suiteId });
  }

  function rerunCase(run: ApiTestRun, testCaseId: string) {
    const testCase = allCases.find((item) => item.id === testCaseId);
    if (!testCase) return void toast.error("The original test case no longer exists.");
    runCases({ name: `${run.name}: ${testCase.name}`, testCases: [testCase] });
  }

  const progress = useMemo(() => {
    const caseEvents = progressEvents.filter((event) => event.scope === "case");
    const completed = new Set(caseEvents.flatMap((event) =>
      (event.state === "completed" || event.state === "skipped") && event.caseIndex !== undefined
        ? [event.caseIndex]
        : []
    ));
    let running = caseEvents.findLast((event) => event.state === "running");
    if (running && caseEvents.some((event) =>
      (event.state === "completed" || event.state === "skipped")
      && event.caseIndex === running?.caseIndex
    )) running = undefined;
    return {
      completed: completed.size,
      total: running?.totalCases ?? caseEvents.at(-1)?.totalCases ?? 0,
      currentTestCaseId: mutation.isPending ? running?.testCaseId : undefined,
      attempt: mutation.isPending ? running?.attempt : undefined,
    };
  }, [mutation.isPending, progressEvents]);

  function cancelRun() {
    if (!controllerRef.current || controllerRef.current.signal.aborted) return;
    controllerRef.current.abort();
    toast.info("Canceling the active test run…");
  }

  return {
    runCases,
    runWorkflow,
    rerunRun,
    rerunCase,
    cancelRun,
    progress,
    isRunning: mutation.isPending,
  };
}

export type ApiTestExecution = ReturnType<typeof useApiTestExecution>;
