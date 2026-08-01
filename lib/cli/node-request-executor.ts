import { materializeEndpointRequest } from "@/lib/endpoints/request";
import type { EndpointConfig } from "@/lib/endpoints/types";
import type { PlaceholderContext } from "@/lib/placeholders";
import { redactText } from "@/lib/testing/evidence";
import {
  materializeRequestVariant,
  RequestMaterializationError,
  type RequestInputDescriptor,
} from "@/lib/testing/request-variants";
import type { RequestExecutor } from "@/lib/testing/runner";
import type { ExecutableApiTestCase } from "@/lib/testing/types";
import { Agent } from "undici";
import type { MutualTlsMaterial } from "@/lib/testing/credential-vault";
import { createTraceContext, TRACEPARENT_HEADER } from "@/lib/testing/tracing";

/**
 * A dispatcher carrying client certificates.
 *
 * Node's built-in `fetch` is undici, and undici reads TLS material from a
 * dispatcher rather than from request options — so this is the only way to
 * present a client certificate without hand-rolling a second HTTP client.
 */
function createMutualTlsDispatcher(material: MutualTlsMaterial): Agent {
  return new Agent({
    connect: {
      cert: material.certificate,
      key: material.key,
      ...(material.ca ? { ca: material.ca } : {}),
      rejectUnauthorized: material.rejectUnauthorized,
    },
  });
}

/**
 * The headless counterpart to the browser's request executor.
 *
 * The browser routes through the app proxy to escape CORS; Node has no such
 * constraint and calls the target directly. Everything that decides *what* the
 * request is — placeholder substitution, variant materialization, mutation
 * plans, redaction — is the same shared code, so results stay identical.
 *
 * `prepareEndpointExecution` is deliberately not reused: it reads Zustand
 * stores for auth state and drag bindings, which exist only in the browser.
 * Live bindings are an interactive feature and have no meaning in CI.
 */

export type NodeExecutionSource = (
  testCase: ExecutableApiTestCase,
  context: Parameters<RequestExecutor>[1]
) => {
  testCase: ExecutableApiTestCase;
  endpoint: EndpointConfig;
  secretValues?: string[];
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

function absoluteUrl(path: string, baseUrl: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return new URL(path, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).toString();
}

async function readResponseBody(response: Response): Promise<{
  body: unknown;
  bodyBytes: number;
}> {
  const text = await response.text();
  const bodyBytes = new TextEncoder().encode(text).length;
  if (text.length === 0) return { body: undefined, bodyBytes };
  try {
    return { body: JSON.parse(text) as unknown, bodyBytes };
  } catch {
    return { body: text, bodyBytes };
  }
}

export function createNodeRequestExecutor({
  baseUrl,
  token,
  source,
  fetchImplementation = fetch,
  mutualTls,
}: {
  baseUrl: string;
  token?: string;
  source: NodeExecutionSource;
  fetchImplementation?: typeof fetch;
  /** Client certificate material for a target that demands mTLS. */
  mutualTls?: MutualTlsMaterial;
}): RequestExecutor {
  // Undici reads TLS material from a dispatcher, not from `fetch` options, so
  // the agent is built once here rather than per request.
  const dispatcher = mutualTls ? createMutualTlsDispatcher(mutualTls) : undefined;
  return async ({ testCase }, context) => {
    const prepared = source(testCase, context);
    const endpoint = prepared.endpoint;
    const placeholderContext: PlaceholderContext = {
      scalars: token ? { token } : {},
      stepResponses: [],
    };
    const materialized = materializeEndpointRequest(endpoint, placeholderContext);
    const variant = materializeRequestVariant(
      {
        request: {
          method: endpoint.method,
          url: absoluteUrl(materialized.url, baseUrl),
          headers: {
            ...materialized.headers,
            ...(token ? { authorization: `Bearer ${token}` } : {}),
          },
          body: materialized.bodyAllowed && endpoint.body.trim()
            ? endpoint.body
            : undefined,
        },
        inputs: requestInputs(endpoint),
        endpoint,
        secretValues: prepared.secretValues,
        auth: { headerNames: ["authorization"] },
      },
      prepared.testCase.requestVariant,
      prepared.testCase.requestMutationPlan
    );
    if (!variant.supported) throw new RequestMaterializationError(variant.reason);

    // A fresh trace per request, so a failed assertion links to the span the
    // backend recorded rather than to a guess from timestamps.
    const trace = createTraceContext();
    variant.request.headers[TRACEPARENT_HEADER] = trace.traceparent;

    const started = performance.now();
    let response: Response;
    try {
      response = await fetchImplementation(variant.request.url, {
        method: variant.request.method,
        headers: variant.request.headers,
        body: variant.request.body,
        signal: context.signal,
        redirect: "manual",
        ...(dispatcher ? ({ dispatcher } as Record<string, unknown>) : {}),
      } as RequestInit);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(redactText(message, { secretValues: prepared.secretValues }));
    }
    const { body, bodyBytes } = await readResponseBody(response);

    return {
      request: variant.request,
      response: {
        status: response.status,
        headers: Object.fromEntries(response.headers.entries()),
        body,
        bodyBytes,
        durationMs: Math.round(performance.now() - started),
      },
      testCase: prepared.testCase,
      secretValues: prepared.secretValues,
    };
  };
}
