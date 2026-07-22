"use client";

import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAccount, useChainId } from "wagmi";
import { buildEndpointContext, prepareEndpointExecution } from "@/lib/endpoints/execution";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { proxyFetch, resolveUrl } from "@/lib/proxy-client";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { useTestRunsStore } from "@/lib/stores/test-runs-store";
import {
  runTestBatch,
  type RequestExecutor,
} from "@/lib/testing/runner";
import {
  materializeRequestVariant,
  type RequestInputDescriptor,
} from "@/lib/testing/request-variants";
import type { ApiTestCase, ApiTestRun } from "@/lib/testing/types";

type RunRequest = {
  name: string;
  testCases: ApiTestCase[];
  suiteId?: string;
  stopOnFailure?: boolean;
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

export function useApiTestExecution(backendId: string) {
  const { address } = useAccount();
  const chainId = useChainId();
  const recordRun = useTestRunsStore((state) => state.startRun);

  const mutation = useMutation({
    mutationFn: async ({
      name,
      testCases,
      suiteId,
      stopOnFailure = false,
    }: RunRequest) => {
      const profile = useAuthStore.getState().profiles[backendId];
      if (!profile) throw new Error("The backend profile no longer exists.");

      const execute: RequestExecutor = async (
        { testCase, endpointId },
        { signal }
      ) => {
        const auth = useAuthStore.getState();
        const endpoints = useEndpointsStore.getState().endpoints;
        const source = endpoints.find((endpoint) => endpoint.id === endpointId);
        if (!source) throw new Error("The endpoint no longer exists.");
        const sourceBackendId = source.backendId ?? auth.defaultProfileId;
        if (sourceBackendId !== backendId) {
          throw new Error("The test endpoint belongs to another backend.");
        }
        const context = buildEndpointContext(address, chainId, backendId);
        const prepared = prepareEndpointExecution(source, context);
        const absoluteUrl = resolveUrl(prepared.url, profile.baseUrl);
        const materialized = materializeRequestVariant(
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
        if (!materialized.supported) {
          throw new Error(materialized.reason);
        }
        const request = materialized.request;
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
          testCases,
          stopOnFailure,
          suiteId,
        },
        execute,
        undefined,
        {
          timeoutMs: 30_000,
          evidence: {
            secretValues: profile.token ? [profile.token] : [],
          },
        }
      );
    },
    onSuccess: (run) => {
      recordRun(run);
      if (run.status === "passed") {
        toast.success(`${run.name}: ${run.passed}/${run.total} passed`);
      } else {
        toast.error(
          `${run.name}: ${run.failed + run.errors} failed or errored`
        );
      }
    },
    onError: (error) => toast.error(error.message),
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

  return {
    runCases,
    rerunRun,
    rerunCase,
    isRunning: mutation.isPending,
  };
}
