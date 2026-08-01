import { describe, expect, it } from "vitest";
import { createEndpointMockHandler, type MockEndpoint } from "./mock-handler";
import {
  applyStateful,
  createMockStore,
  scenarioEffect,
  type MockScenario,
} from "./virtualisation";

function scenario(overrides: Partial<MockScenario> = {}): MockScenario {
  return {
    id: "scenario-1",
    name: "test",
    kind: "documented",
    operationKeys: [],
    latencyMs: 0,
    ...overrides,
  };
}

const endpoints: MockEndpoint[] = [
  {
    id: "e-list",
    method: "GET",
    path: "/posts",
    responses: [
      {
        status: "200",
        schema: { type: "array", items: { type: "object", properties: { id: { type: "integer" } } } },
      },
    ],
  },
  {
    id: "e-create",
    method: "POST",
    path: "/posts",
    responses: [{ status: "201", schema: { type: "object", properties: { id: { type: "integer" } } } }],
  },
  {
    id: "e-read",
    method: "GET",
    path: "/posts/{id}",
    responses: [{ status: "200", schema: { type: "object", properties: { id: { type: "integer" } } } }],
  },
];

describe("scenarios are explicit, never random", () => {
  it("does nothing when no scenario is active", () => {
    expect(scenarioEffect(undefined, "GET /posts")).toEqual({
      delayMs: 0,
      emptyCollection: false,
    });
  });

  it("injects a delay without changing the response", () => {
    const effect = scenarioEffect(scenario({ kind: "slow", latencyMs: 2_000 }), "GET /posts");
    expect(effect.delayMs).toBe(2_000);
    expect(effect.override).toBeUndefined();
  });

  it("gives rate limiting and unavailability a retry-after", () => {
    // Without one there is nothing for a client's backoff logic to read, and
    // the scenario tests nothing useful.
    expect(scenarioEffect(scenario({ kind: "rate-limited" }), "GET /posts").override).toMatchObject(
      { status: 429, headers: { "retry-after": "1" } }
    );
    expect(scenarioEffect(scenario({ kind: "unavailable" }), "GET /posts").override).toMatchObject(
      { status: 503 }
    );
  });

  it("applies only to the operations it names", () => {
    const scoped = scenario({ kind: "error", operationKeys: ["GET /orders"] });
    expect(scenarioEffect(scoped, "GET /posts").override).toBeUndefined();
    expect(scenarioEffect(scoped, "GET /orders").override).toMatchObject({ status: 500 });
  });
});

describe("scenarios through the handler", () => {
  it("replaces the documented response with an injected failure", () => {
    const handle = createEndpointMockHandler(endpoints, {
      seed: "s",
      scenario: scenario({ kind: "error", status: 502 }),
    });
    const response = handle({ method: "GET", url: "/posts" });
    expect(response.status).toBe(502);
    expect(JSON.parse(response.body)).toMatchObject({ error: expect.any(String) });
  });

  it("reports the delay rather than sleeping, so the handler stays pure", () => {
    const handle = createEndpointMockHandler(endpoints, {
      seed: "s",
      scenario: scenario({ kind: "slow", latencyMs: 1_500 }),
    });
    expect(handle({ method: "GET", url: "/posts" }).delayMs).toBe(1_500);
  });

  it("empties a synthesised collection", () => {
    const handle = createEndpointMockHandler(endpoints, {
      seed: "s",
      scenario: scenario({ kind: "empty" }),
    });
    expect(JSON.parse(handle({ method: "GET", url: "/posts" }).body)).toEqual([]);
  });
});

describe("stateful mocking", () => {
  it("serves what was written back to the read that follows", () => {
    // The sequence a stateless mock cannot express, and the one that exposes
    // most client bugs.
    const store = createMockStore();
    const handle = createEndpointMockHandler(endpoints, { seed: "s", store });

    const created = handle({
      method: "POST",
      url: "/posts",
      body: { title: "hello" },
    });
    expect(created.status).toBe(201);
    const record = JSON.parse(created.body) as { id: string; title: string };
    expect(record.title).toBe("hello");

    const read = handle({ method: "GET", url: `/posts/${record.id}` });
    expect(read.status).toBe(200);
    expect(JSON.parse(read.body)).toEqual(record);
  });

  it("is deterministic, so a replayed suite stays reproducible", () => {
    const first = createMockStore();
    const second = createMockStore();
    const body = { title: "hello" };
    const one = createEndpointMockHandler(endpoints, { seed: "s", store: first })({
      method: "POST",
      url: "/posts",
      body,
    });
    const two = createEndpointMockHandler(endpoints, { seed: "s", store: second })({
      method: "POST",
      url: "/posts",
      body,
    });
    expect(one.body).toBe(two.body);
  });

  it("404s a read for something never created", () => {
    const store = createMockStore();
    const handle = createEndpointMockHandler(endpoints, { seed: "s", store });
    expect(handle({ method: "GET", url: "/posts/999999" }).status).toBe(404);
  });

  it("lists what was created, and 204s a delete", () => {
    const store = createMockStore();
    const handle = createEndpointMockHandler(endpoints, { seed: "s", store });
    const created = JSON.parse(
      handle({ method: "POST", url: "/posts", body: { title: "a" } }).body
    ) as { id: string };

    const listed = JSON.parse(handle({ method: "GET", url: "/posts" }).body) as unknown[];
    expect(listed).toHaveLength(1);

    const outcome = applyStateful(store, {
      method: "DELETE",
      pathname: `/posts/${created.id}`,
      seed: "s",
    });
    expect(outcome.kind).toBe("deleted");
    expect(applyStateful(store, { method: "GET", pathname: `/posts/${created.id}`, seed: "s" }).kind)
      .toBe("missing");
  });

  it("falls through to the documented response for shapes it cannot serve", () => {
    const store = createMockStore();
    expect(
      applyStateful(store, { method: "OPTIONS", pathname: "/posts", seed: "s" }).kind
    ).toBe("passthrough");
  });

  it("stays stateless unless a store is supplied", () => {
    const handle = createEndpointMockHandler(endpoints, { seed: "s" });
    const created = handle({ method: "POST", url: "/posts", body: { title: "x" } });
    // The documented 201 example, not a stored record.
    expect(created.status).toBe(201);
    expect(handle({ method: "GET", url: "/posts/123" }).status).toBe(200);
  });
});
