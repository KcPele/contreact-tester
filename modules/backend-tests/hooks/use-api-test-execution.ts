"use client";

import { useMutation } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useAccount, useChainId } from "wagmi";
import { buildEndpointContext, prepareEndpointExecution } from "@/lib/endpoints/execution";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { proxyFetch, resolveUrl } from "@/lib/proxy-client";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { useTestingDataStore } from "@/lib/stores/testing-data-store";
import { useTestRunsStore } from "@/lib/stores/test-runs-store";
import { buildDataDrivenIterations } from "@/lib/testing/data-driven-adapter";
import {
  runTestBatch,
  type RequestExecutor,
} from "@/lib/testing/runner";
import {
  materializeRequestVariant,
  type RequestInputDescriptor,
} from "@/lib/testing/request-variants";
import type { ApiTestCase, ApiTestRun } from "@/lib/testing/types";
import type { TestProgressEvent } from "@/lib/testing/progress";

type RunRequest = {
  name: string;
  testCases: ApiTestCase[];
  suiteId?: string;
  stopOnFailure?: boolean;
};

type MaterializedCases = {
  testCases: ApiTestCase[];
  endpoints: Map<string, EndpointConfig>;
  redactionValues: string[];
};

function requestInputs(endpoint: EndpointConfig): RequestInputDescriptor[] {
  return (endpoint.queryParams ?? [])
    .filter((param) => param.enabled)
    .map((param) => ({
      location: "query" as const,
      name: param.name,
      required: param.required,
    }));
}

function usesDataTemplate(testCase: ApiTestCase, endpoint: EndpointConfig) {
  return /\{\{\s*(env|data|secret)\./.test(JSON.stringify([testCase, endpoint]));
}

function materializeCases(
  backendId: string,
  testCases: ApiTestCase[],
  endpoints: EndpointConfig[],
  defaultProfileId: string,
  backendToken: string | null | undefined
): MaterializedCases {
  const data = useTestingDataStore.getState();
  const environmentId = data.activeEnvironmentIds[backendId];
  const environment = data.environments.find(
    (candidate) => candidate.id === environmentId && candidate.backendId === backendId
  );
  const resolvedEndpoints = new Map<string, EndpointConfig>();
  const resolvedCases: ApiTestCase[] = [];
  const redactionValues = new Set<string>();

  for (const testCase of testCases) {
    const endpoint = endpoints.find((candidate) => candidate.id === testCase.endpointId);
    if (!endpoint) throw new Error(`Endpoint for “${testCase.name}” no longer exists.`);
    const endpointBackendId = endpoint.backendId ?? defaultProfileId;
    if (endpointBackendId !== backendId) {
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

    const runtimeSecrets = Object.fromEntries(
      environment.secretReferences.flatMap((reference) =>
        reference.source === "backend-token" && backendToken
          ? [[reference.reference, backendToken]]
          : []
      )
    );
    const result = buildDataDrivenIterations({
      backendId,
      testCase,
      endpoint,
      environment,
      runtimeSecrets,
    });
    if (!result.ok) {
      throw new Error(result.errors.map((error) => error.message).join("; "));
    }
    const iteration = result.iterations[0];
    if (!iteration) {
      throw new Error(`No enabled data iteration exists for “${testCase.name}”.`);
    }
    resolvedCases.push(iteration.testCase);
    resolvedEndpoints.set(iteration.testCase.id, iteration.endpoint);
    result.redactionValues.forEach((value) => redactionValues.add(value));
  }

  return {
    testCases: resolvedCases,
    endpoints: resolvedEndpoints,
    redactionValues: [...redactionValues],
  };
}

export function useApiTestExecution(backendId: string) {
  const { address } = useAccount();
  const chainId = useChainId();
  const recordRun = useTestRunsStore((state) => state.startRun);
  const controllerRef = useRef<AbortController | undefined>(undefined);
  const [progressEvents, setProgressEvents] = useState<TestProgressEvent[]>([]);

  const mutation = useMutation({
    mutationFn: async ({
      name,
      testCases,
      suiteId,
      stopOnFailure = false,
    }: RunRequest) => {
      const controller = new AbortController();
      controllerRef.current = controller;
      setProgressEvents([]);
      const profile = useAuthStore.getState().profiles[backendId];
      if (!profile) throw new Error("The backend profile no longer exists.");
      const auth = useAuthStore.getState();
      const sourceEndpoints = useEndpointsStore.getState().endpoints;
      const materialized = materializeCases(
        backendId,
        testCases,
        sourceEndpoints,
        auth.defaultProfileId,
        profile.token
      );

      const execute: RequestExecutor = async (
        { testCase, endpointId },
        { signal }
      ) => {
        const auth = useAuthStore.getState();
        const source = materialized.endpoints.get(testCase.id) ??
          sourceEndpoints.find((endpoint) => endpoint.id === endpointId);
        if (!source) throw new Error("The endpoint no longer exists.");
        const sourceBackendId = source.backendId ?? auth.defaultProfileId;
        if (sourceBackendId !== backendId) {
          throw new Error("The test endpoint belongs to another backend.");
        }
        const context = buildEndpointContext(address, chainId, backendId);
        const prepared = prepareEndpointExecution(source, context);
        const absoluteUrl = resolveUrl(prepared.url, profile.baseUrl);
        const requestVariant = materializeRequestVariant(
          {
            request: {
              method: source.method,
              url: absoluteUrl,
              headers: {
                ...prepared.headers,
                ...(profile.token
                  ? { authorization: `Bearer ${profile.token}` }
                  : {}),
              },
              body: prepared.body,
            },
            inputs: requestInputs(source),
            auth: { headerNames: ["authorization"] },
          },
          testCase.requestVariant
        );
        if (!requestVariant.supported) {
          throw new Error(requestVariant.reason);
        }
        const request = requestVariant.request;
        const started = performance.now();
        const result = await proxyFetch({
          url: request.url,
          method: source.method,
          body: request.body,
          headers: request.headers,
          profileId: backendId,
          auth: false,
          signal,
        });
        const durationMs = Math.round(performance.now() - started);
        if ("error" in result) throw new Error(result.error);

        return {
          request,
          response: {
            status: result.status,
            headers: result.headers,
            body: result.data,
            durationMs,
          },
        };
      };

      return runTestBatch(
        {
          backendId,
          name,
          trigger: "manual",
          testCases: materialized.testCases,
          stopOnFailure,
          suiteId,
        },
        execute,
        undefined,
        {
          timeoutMs: 30_000,
          signal: controller.signal,
          retry: {
            maxAttempts: 2,
            retryStatuses: [429, 503],
            delayMs: 250,
          },
          onProgress: (event) => {
            setProgressEvents((current) => [...current, event]);
          },
          evidence: {
            secretValues: [
              ...(profile.token ? [profile.token] : []),
              ...materialized.redactionValues,
            ],
          },
        }
      );
    },
    onSuccess: (run) => {
      recordRun(run);
      if (run.status === "canceled") {
        toast.info(`${run.name} was canceled`);
      } else if (run.status === "passed") {
        toast.success(`${run.name}: ${run.passed}/${run.total} passed`);
      } else {
        toast.error(
          `${run.name}: ${run.failed + run.errors} failed or errored`
        );
      }
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => {
      controllerRef.current = undefined;
    },
  });

  const allCases = useApiTestsStore((state) => state.testCases);

  function runCases(request: RunRequest) {
    if (request.testCases.length === 0) {
      toast.error("There are no matching test cases to run.");
      return;
    }
    mutation.mutate(request);
  }

  function rerunRun(run: ApiTestRun) {
    const ids = new Set(run.results.map((result) => result.testCaseId));
    runCases({
      name: `${run.name} re-run`,
      testCases: allCases.filter((testCase) => ids.has(testCase.id)),
      suiteId: run.suiteId,
    });
  }

  function rerunCase(run: ApiTestRun, testCaseId: string) {
    const testCase = allCases.find((candidate) => candidate.id === testCaseId);
    if (!testCase) {
      toast.error("The original test case no longer exists.");
      return;
    }
    runCases({ name: `${run.name}: ${testCase.name}`, testCases: [testCase] });
  }

  const progress = useMemo(() => {
    const caseEvents = progressEvents.filter((event) => event.scope === "case");
    const completedIds = new Set(
      caseEvents
        .filter((event) => event.state === "completed" || event.state === "skipped")
        .map((event) => event.testCaseId)
    );
    let running: (typeof caseEvents)[number] | undefined;
    for (const event of caseEvents) {
      if (event.state === "running") running = event;
      if (
        (event.state === "completed" || event.state === "skipped") &&
        running?.testCaseId === event.testCaseId
      ) {
        running = undefined;
      }
    }
    return {
      completed: completedIds.size,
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
    rerunRun,
    rerunCase,
    cancelRun,
    progress,
    isRunning: mutation.isPending,
  };
}
