import { buildEndpointContext, prepareEndpointExecution } from "@/lib/endpoints/execution";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { proxyFetch, resolveUrl } from "@/lib/proxy-client";
import type { BackendProfile } from "@/lib/stores/auth-store";
import { redactText } from "@/lib/testing/evidence";
import {
  materializeRequestVariant,
  RequestMaterializationError,
  type RequestInputDescriptor,
} from "@/lib/testing/request-variants";
import type { RequestExecutor } from "@/lib/testing/runner";
import type { ExecutableApiTestCase } from "@/lib/testing/types";

export type PreparedTestExecution = {
  testCase: ExecutableApiTestCase;
  endpoint: EndpointConfig;
  secretValues?: string[];
};

type ExecutionSource = (
  testCase: ExecutableApiTestCase,
  context: Parameters<RequestExecutor>[1]
) => PreparedTestExecution;

function requestInputs(endpoint: EndpointConfig): RequestInputDescriptor[] {
  return (endpoint.queryParams ?? [])
    .filter((param) => param.enabled)
    .map((param) => ({
      location: "query" as const,
      name: param.name,
      required: param.required,
    }));
}

export function createApiTestRequestExecutor({
  backendId,
  address,
  chainId,
  profile,
  source,
}: {
  backendId: string;
  address?: string;
  chainId: number;
  profile: BackendProfile;
  source: ExecutionSource;
}): RequestExecutor {
  return async ({ testCase }, context) => {
    const preparedSource = source(testCase, context);
    const endpoint = preparedSource.endpoint;
    const resolvedCase = preparedSource.testCase;
    const endpointContext = buildEndpointContext(address, chainId, backendId);
    const prepared = prepareEndpointExecution(endpoint, endpointContext);
    const absoluteUrl = resolveUrl(prepared.url, profile.baseUrl);
    const variant = materializeRequestVariant(
      {
        request: {
          method: endpoint.method,
          url: absoluteUrl,
          headers: {
            ...prepared.headers,
            ...(profile.token ? { authorization: `Bearer ${profile.token}` } : {}),
          },
          body: prepared.body,
        },
        inputs: requestInputs(endpoint),
        endpoint,
        secretValues: preparedSource.secretValues,
        auth: { headerNames: ["authorization"] },
      },
      resolvedCase.requestVariant,
      resolvedCase.requestMutationPlan
    );
    if (!variant.supported) throw new RequestMaterializationError(variant.reason);
    const started = performance.now();
    const result = await proxyFetch({
      url: variant.request.url,
      method: variant.request.method as EndpointConfig["method"],
      body: variant.request.body,
      headers: variant.request.headers,
      profileId: backendId,
      auth: false,
      signal: context.signal,
    });
    if ("error" in result) {
      throw new Error(redactText(result.error, {
        secretValues: preparedSource.secretValues,
      }));
    }
    return {
      request: variant.request,
      response: {
        status: result.status,
        headers: result.headers,
        body: result.data,
        bodyBytes: result.bodyBytes,
        durationMs: Math.round(performance.now() - started),
      },
      testCase: resolvedCase,
      secretValues: preparedSource.secretValues,
    };
  };
}
