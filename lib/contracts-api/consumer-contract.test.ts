import { describe, expect, it } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import {
  canDeployProvider,
  schemaHasPath,
  verifyConsumerContract,
  type ConsumerContract,
} from "./consumer-contract";
import {
  contractFromTraffic,
  mergeExchanges,
  shapePaths,
  templatePath,
} from "./traffic-recording";

const timestamp = "2026-07-31T00:00:00.000Z";

function provider(overrides: Partial<EndpointConfig> = {}): EndpointConfig {
  return {
    id: "endpoint-1",
    name: "Get post",
    method: "GET",
    url: "/posts/{id}",
    body: "",
    responseDefinitions: [
      {
        status: "200",
        description: "ok",
        schema: {
          type: "object",
          properties: {
            id: { type: "integer" },
            title: { type: "string" },
            author: { type: "object", properties: { name: { type: "string" } } },
          },
        },
      },
      { status: "404", description: "missing" },
    ],
    ...overrides,
  };
}

function contract(overrides: Partial<ConsumerContract> = {}): ConsumerContract {
  return {
    id: "consumer-1",
    consumerName: "web-app",
    providerBackendId: "backend-1",
    version: "1.0.0",
    createdAt: timestamp,
    updatedAt: timestamp,
    expectations: [
      {
        id: "expectation-1",
        operationKey: "GET /posts/{id}",
        statuses: [200, 404],
        readsPaths: ["id", "title", "author.name"],
        sendsParameters: ["path:id"],
        sendsBodyPaths: [],
        observations: 12,
      },
    ],
    ...overrides,
  };
}

describe("schema path resolution", () => {
  const schema = {
    type: "object",
    properties: {
      items: {
        type: "array",
        items: { type: "object", properties: { title: { type: "string" } } },
      },
    },
  };

  it("steps into array items for numeric segments", () => {
    expect(schemaHasPath(schema, "items.0.title")).toBe(true);
    expect(schemaHasPath(schema, "items.0.missing")).toBe(false);
  });

  it("credits a path declared in any union branch", () => {
    const union = {
      oneOf: [
        { type: "object", properties: { a: { type: "string" } } },
        { type: "object", properties: { b: { type: "string" } } },
      ],
    };
    expect(schemaHasPath(union, "b")).toBe(true);
  });

  it("does not claim breakage against an open schema", () => {
    const open = { type: "object", additionalProperties: true };
    expect(schemaHasPath(open, "anything")).toBe(true);
  });
});

describe("verifying a consumer", () => {
  it("passes when the provider still satisfies every expectation", () => {
    const result = verifyConsumerContract({ contract: contract(), provider: [provider()] });
    expect(result.safeToDeploy).toBe(true);
    expect(result.violations).toEqual([]);
    expect(result.verified).toBe(1);
  });

  it("flags a removed operation and names who called it", () => {
    const result = verifyConsumerContract({ contract: contract(), provider: [] });
    expect(result.safeToDeploy).toBe(false);
    expect(result.violations[0]).toMatchObject({ kind: "operation-missing" });
    expect(result.violations[0].consumerImpact).toContain("12 observed");
  });

  it("flags a field the consumer reads that the provider dropped", () => {
    const without = provider({
      responseDefinitions: [
        {
          status: "200",
          description: "ok",
          schema: { type: "object", properties: { id: { type: "integer" } } },
        },
        { status: "404", description: "missing" },
      ],
    });
    const result = verifyConsumerContract({ contract: contract(), provider: [without] });
    const kinds = result.violations.map((entry) => entry.kind);
    expect(kinds).toContain("response-field-missing");
    expect(result.safeToDeploy).toBe(false);
  });

  it("flags a status the consumer handles that is no longer documented", () => {
    const without = provider({
      responseDefinitions: [provider().responseDefinitions![0]],
    });
    expect(
      verifyConsumerContract({ contract: contract(), provider: [without] }).violations.map(
        (entry) => entry.kind
      )
    ).toContain("status-undocumented");
  });

  it("flags a new required input the consumer does not send", () => {
    const stricter = provider({
      parameterDefinitions: [
        { name: "id", location: "path", required: true },
        { name: "tenant", location: "header", required: true },
      ],
    });
    const result = verifyConsumerContract({ contract: contract(), provider: [stricter] });
    expect(result.violations.map((entry) => entry.kind)).toContain("required-input-added");
  });

  it("reports an undocumented provider as unverifiable rather than safe", () => {
    const bare = provider({ responseDefinitions: [] });
    const result = verifyConsumerContract({ contract: contract(), provider: [bare] });
    expect(result.unverifiable).toEqual(["GET /posts/{id}"]);
    expect(result.verified).toBe(0);
  });
});

describe("the deploy decision", () => {
  it("is safe only when every recorded consumer verifies", () => {
    const decision = canDeployProvider({
      contracts: [contract(), contract({ id: "c-2", consumerName: "mobile" })],
      provider: [provider()],
    });
    expect(decision.safeToDeploy).toBe(true);
    expect(decision.consumersChecked).toBe(2);
  });

  it("reports how many consumers it knew about, since silence is not safety", () => {
    const decision = canDeployProvider({ contracts: [], provider: [provider()] });
    expect(decision.safeToDeploy).toBe(true);
    expect(decision.consumersChecked).toBe(0);
  });

  it("orders verifications deterministically", () => {
    const decision = canDeployProvider({
      contracts: [contract({ consumerName: "z" }), contract({ consumerName: "a" })],
      provider: [provider()],
    });
    expect(decision.verifications.map((entry) => entry.consumerName)).toEqual(["a", "z"]);
  });
});

describe("recording traffic as shape", () => {
  it("collapses identifiers so one operation is not recorded as hundreds", () => {
    expect(templatePath("/posts/42/comments/7")).toBe("/posts/{id}/comments/{id}");
    expect(templatePath("/users/3f8b0a1c-1d0e-4f2b-9c7a-2b6d5e4f8a90")).toBe("/users/{id}");
    expect(templatePath("/wallets/0x0000000000000000000000000000000000000001")).toBe(
      "/wallets/{address}"
    );
  });

  it("records paths, never values", () => {
    const paths = shapePaths({ id: 1, user: { email: "a@b.c" }, tags: ["x", "y"] });
    expect(paths).toEqual(["id", "tags.0", "user.email"]);
    expect(paths.join(" ")).not.toContain("a@b.c");
  });

  it("collapses an array to one shape", () => {
    expect(shapePaths([{ a: 1 }, { a: 2 }, { a: 3 }])).toEqual(["0.a"]);
  });

  it("merges repeat observations and counts them", () => {
    const exchange = {
      method: "GET",
      path: "/posts/1",
      status: 200,
      parameters: ["query:draft"],
      requestBodyPaths: [],
      responseBodyPaths: ["id"],
      durationMs: 5,
      observedAt: timestamp,
    };
    const once = mergeExchanges([], exchange);
    const twice = mergeExchanges(once, {
      ...exchange,
      path: "/posts/2",
      status: 404,
      responseBodyPaths: ["error"],
    });
    expect(twice).toHaveLength(1);
    expect(twice[0]).toMatchObject({
      operationKey: "GET /posts/{id}",
      statuses: [200, 404],
      responseBodyPaths: ["error", "id"],
      observations: 2,
    });
  });

  it("never records a credential-bearing input, even by name", () => {
    const merged = mergeExchanges([], {
      method: "GET",
      path: "/posts",
      status: 200,
      parameters: [
        "header:authorization",
        "header:x-api-key",
        "query:api_key",
        "cookie:session",
        "query:page",
      ],
      requestBodyPaths: [],
      responseBodyPaths: [],
      durationMs: 1,
      observedAt: timestamp,
    });
    expect(merged[0].parameters).toEqual(["query:page"]);
  });

  it("builds a contract from recorded traffic above a minimum", () => {
    const samples = mergeExchanges([], {
      method: "GET",
      path: "/posts/1",
      status: 200,
      parameters: [],
      requestBodyPaths: [],
      responseBodyPaths: ["id", "title"],
      durationMs: 5,
      observedAt: timestamp,
    });
    expect(
      contractFromTraffic({
        samples,
        consumerName: "web-app",
        providerBackendId: "backend-1",
        minimumObservations: 2,
        now: timestamp,
      }).expectations
    ).toEqual([]);

    const built = contractFromTraffic({
      samples,
      consumerName: "web-app",
      providerBackendId: "backend-1",
      now: timestamp,
    });
    expect(built.expectations[0]).toMatchObject({
      operationKey: "GET /posts/{id}",
      readsPaths: ["id", "title"],
      observations: 1,
    });
  });
});
