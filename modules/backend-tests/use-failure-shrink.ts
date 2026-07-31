"use client";

import { useState } from "react";
import { toast } from "sonner";
import { proxyFetch } from "@/lib/proxy-client";
import { useApiTestsStore } from "@/lib/stores/api-tests-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { evaluateAssertions } from "@/lib/testing/assertions";
import { shrinkFailingRequest, type ShrinkResult } from "@/lib/testing/shrink";
import type { HttpMethod } from "@/lib/stores/endpoints-store";
import type { TestCaseRunResult, TestRequestRecord } from "@/lib/testing/types";

/**
 * Minimises a recorded failure by replaying reduced requests.
 *
 * Stored evidence is redacted, so the recorded `authorization` header holds a
 * placeholder rather than a token. Replaying it verbatim would authenticate as
 * nobody and shrink an assertion failure into a 401. The header is dropped and
 * the proxy re-attaches the live credential instead.
 */
export function useFailureShrink(backendId: string, result: TestCaseRunResult) {
  const testCase = useApiTestsStore((state) =>
    state.testCases.find((entry) => entry.id === result.testCaseId)
  );
  const endpoint = useEndpointsStore((state) =>
    state.endpoints.find((entry) => entry.id === result.endpointId)
  );
  const [busy, setBusy] = useState(false);
  const [shrunk, setShrunk] = useState<ShrinkResult | undefined>(undefined);

  const available = Boolean(
    testCase && result.request && (result.status === "failed" || result.status === "error")
  );

  const run = async () => {
    if (!testCase || !result.request) return;
    setBusy(true);
    setShrunk(undefined);
    try {
      const outcome = await shrinkFailingRequest({
        result,
        request: result.request,
        options: { budget: 20, ...(endpoint ? { endpoint } : {}) },
        verify: async (candidate: TestRequestRecord) => {
          const headers = Object.fromEntries(
            Object.entries(candidate.headers).filter(
              ([name]) => name.toLowerCase() !== "authorization"
            )
          );
          const started = performance.now();
          const response = await proxyFetch({
            url: candidate.url,
            method: candidate.method as HttpMethod,
            body: candidate.body,
            headers,
            profileId: backendId,
          });
          // A transport failure is not the failure under investigation, so the
          // reduction is rejected rather than reported as a reproduction.
          if (!("data" in response)) return undefined;
          const assertionResults = evaluateAssertions(testCase.assertions, {
            status: response.status,
            headers: response.headers,
            body: response.data,
            durationMs: Math.round(performance.now() - started),
          });
          const failed = assertionResults.filter((entry) => !entry.passed);
          if (failed.length === 0) return undefined;
          return {
            status: response.status,
            failedAssertionIds: failed.map((entry) => entry.assertionId).sort(),
          };
        },
      });
      if (!outcome) {
        toast.info("This result has no reproducible failure to minimise.");
        return;
      }
      setShrunk(outcome);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Minimising failed.");
    } finally {
      setBusy(false);
    }
  };

  return { available, busy, shrunk, run };
}
