import { beforeEach, describe, expect, test, vi } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import type { BackendProfile } from "@/lib/stores/auth-store";
import type { ExecutableApiTestCase } from "@/lib/testing/types";

const mocks = vi.hoisted(() => ({ proxyFetch: vi.fn() }));

vi.mock("@/lib/endpoints/execution", () => ({
  buildEndpointContext: () => ({}),
  prepareEndpointExecution: (endpoint: EndpointConfig) => ({
    url: endpoint.url,
    headers: endpoint.headers ?? {},
    body: endpoint.body || undefined,
  }),
}));
vi.mock("@/lib/proxy-client", () => ({
  resolveUrl: (url: string, baseUrl: string) => `${baseUrl}${url}`,
  proxyFetch: mocks.proxyFetch,
}));
vi.mock("@/lib/testing/evidence", () => ({ redactText: (value: string) => value }));

import { createApiTestRequestExecutor } from "./api-test-request-executor";

describe("createApiTestRequestExecutor structural mutations", () => {
  beforeEach(() => {
    mocks.proxyFetch.mockReset().mockResolvedValue({
      ok: true, status: 200, headers: {}, data: { ok: true },
    });
  });

  test("sends the structurally mutated request through the existing proxy path", async () => {
    const endpoint: EndpointConfig = {
      id: "users",
      name: "Users",
      method: "POST",
      url: "/users?q=hello",
      body: "",
      parameterDefinitions: [{
        name: "q", location: "query", required: true, schema: { type: "string" },
      }],
    };
    const testCase: ExecutableApiTestCase = {
      id: "case",
      endpointId: endpoint.id,
      name: "Mutated case",
      enabled: true,
      requestVariant: "default",
      requestMutationPlan: {
        version: 1,
        mutations: [
          { id: "remove-q", kind: "remove", target: { location: "query", name: "q" } },
          { id: "method", kind: "set", target: { location: "method" }, value: "GET" },
        ],
        safePolicy: { methodProbe: { allowedMethods: ["GET"] } },
      },
      assertions: [{
        id: "status", kind: "status-equals", label: "status", enabled: true, expected: 200,
      }],
      source: "manual",
      createdAt: "2026-07-26T00:00:00.000Z",
      updatedAt: "2026-07-26T00:00:00.000Z",
    };
    const executor = createApiTestRequestExecutor({
      backendId: "backend",
      chainId: 1,
      profile: { baseUrl: "https://api.test", token: null } as unknown as BackendProfile,
      source: () => ({ endpoint, testCase }),
    });

    const result = await executor(
      { testCase, endpointId: endpoint.id },
      { signal: new AbortController().signal, variables: {} }
    );

    expect(mocks.proxyFetch).toHaveBeenCalledWith(expect.objectContaining({
      url: "https://api.test/users",
      method: "GET",
    }));
    expect(result.request).toMatchObject({
      url: "https://api.test/users",
      method: "GET",
    });
  });
});
