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
import type { ApiTestCase, ApiTestRun } from "@/lib/testing/types";

type RunRequest = {
  name: string;
  testCases: ApiTestCase[];
  suiteId?: string;
  stopOnFailure?: boolean;
};

function omitRequiredInput(endpoint: EndpointConfig): EndpointConfig {
  const requiredQuery = endpoint.queryParams?.find((param) => param.required);
  if (requiredQuery) {
    return {
      ...endpoint,
      queryParams: endpoint.queryParams?.map((param) =>
        param === requiredQuery ? { ...param, enabled: false } : param
      ),
    };
  }
  const pathSegment = endpoint.url.match(/\/?\{[^}]+\}/)?.[0];
  if (!pathSegment) {
    throw new Error("This endpoint has no representable required input to omit.");
  }
  return { ...endpoint, url: endpoint.url.replace(pathSegment, "") || "/" };
}

function withoutAuthHeaders(
  headers: Record<string, string>,
  token: string | null | undefined
) {
  return Object.fromEntries(
    Object.entries(headers).filter(([name, value]) => {
      const normalized = name.replace(/[^a-z0-9]/gi, "").toLowerCase();
      const sensitiveName = ["authorization", "cookie", "token", "apikey"].some(
        (term) => normalized === term || normalized.endsWith(term)
      );
      return !sensitiveName && (!token || !value.includes(token));
    })
  );
}

function endpointForVariant(endpoint: EndpointConfig, testCase: ApiTestCase) {
  if (testCase.requestVariant === "missing-required") {
    return omitRequiredInput(endpoint);
  }
  if (testCase.requestVariant === "invalid-types") {
    throw new Error("Invalid-type execution needs imported input type metadata.");
  }
  return endpoint;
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
      const execute: RequestExecutor = async ({ testCase, endpointId }) => {
        const auth = useAuthStore.getState();
        const endpoints = useEndpointsStore.getState().endpoints;
        const source = endpoints.find((endpoint) => endpoint.id === endpointId);
        if (!source) throw new Error("The endpoint no longer exists.");
        const sourceBackendId = source.backendId ?? auth.defaultProfileId;
        if (sourceBackendId !== backendId) {
          throw new Error("The test endpoint belongs to another backend.");
        }
        const profile = auth.profiles[backendId];
        if (!profile) throw new Error("The backend profile no longer exists.");

        const endpoint = endpointForVariant(source, testCase);
        const withoutAuth = testCase.requestVariant === "without-auth";
        const context = buildEndpointContext(address, chainId, backendId, {
          includeToken: !withoutAuth,
        });
        const prepared = prepareEndpointExecution(endpoint, context);
        const headers = withoutAuth
          ? withoutAuthHeaders(prepared.headers, profile.token)
          : prepared.headers;
        const started = performance.now();
        const result = await proxyFetch({
          url: prepared.url,
          method: endpoint.method,
          body: prepared.body,
          headers,
          profileId: backendId,
          auth: !withoutAuth,
        });
        const durationMs = Math.round(performance.now() - started);
        if ("error" in result) throw new Error(result.error);

        return {
          request: {
            method: endpoint.method,
            url: resolveUrl(prepared.url, profile.baseUrl),
            headers: {
              ...headers,
              ...(!withoutAuth && profile.token
                ? { authorization: "[REDACTED]" }
                : {}),
            },
            body: prepared.body,
          },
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
        execute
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
