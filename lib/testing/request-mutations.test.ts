import { describe, expect, test } from "vitest";
import type { EndpointConfig } from "../endpoints/types";
import type { RequestMutationPlan, TestRequestRecord } from "./types";
import {
  materializeRequestMutations,
  materializeRequestVariant,
  normalizeRequestMutationPlan,
} from "./request-variants";

function endpoint(patch: Partial<EndpointConfig> = {}): EndpointConfig {
  return {
    id: "users",
    name: "Users",
    method: "POST",
    url: "/users/{id}",
    body: JSON.stringify({ profile: { age: 42, name: "Ada" }, tags: ["one", "two"] }),
    pathParams: { id: "42" },
    queryParams: [
      { name: "tag", value: "[\"one\",\"two\"]", required: false, enabled: true },
      { name: "q ü", value: "hello", required: true, enabled: true },
    ],
    parameterDefinitions: [
      { name: "id", location: "path", required: true, schema: { type: "integer", minimum: 1 } },
      { name: "tag", location: "query", required: false, schema: { type: "array", items: { type: "string" }, uniqueItems: true } },
      { name: "q ü", location: "query", required: true, schema: { type: "string", minLength: 1 } },
      { name: "X-Mode", location: "header", required: true, schema: { type: "string", enum: ["safe", "fast"] } },
      { name: "theme", location: "cookie", required: false, schema: { type: "string" } },
    ],
    headers: { "X-Mode": "safe", Cookie: "theme=dark; session=secret" },
    requestContentType: "application/json",
    requestBodyDefinition: {
      required: true,
      contentType: "application/json",
      schema: {
        type: "object",
        required: ["profile"],
        additionalProperties: false,
        properties: {
          profile: {
            type: "object",
            required: ["age", "name"],
            additionalProperties: false,
            properties: {
              age: { type: "integer", minimum: 1, maximum: 120 },
              name: { type: "string", format: "email", pattern: "^[A-Za-z]+$", enum: ["Ada", "Grace"] },
            },
          },
          tags: { type: "array", items: { type: "string" }, uniqueItems: true },
        },
      },
    },
    ...patch,
  };
}

function request(): TestRequestRecord {
  return {
    method: "POST",
    url: "https://api.example.test/users/42?tag=one&tag=two&q+%C3%BC=hello",
    headers: {
      "X-Mode": "safe",
      "content-type": "application/json",
      Cookie: "theme=dark; session=secret",
    },
    body: JSON.stringify({ profile: { age: 42, name: "Ada" }, tags: ["one", "two"] }),
  };
}

function plan(...mutations: RequestMutationPlan["mutations"]): RequestMutationPlan {
  return { version: 1, mutations };
}

describe("structural request mutations", () => {
  test("normalizes a strict portable plan without mutating it", () => {
    const input = plan({
      id: "remove-query",
      kind: "remove",
      target: { location: "query", name: "q ü" },
    });
    const normalized = normalizeRequestMutationPlan(input);
    expect(normalized).toEqual({ ok: true, plan: input });
    expect(normalized.ok && normalized.plan).not.toBe(input);
  });

  test("removes an encoded named query input using endpoint metadata", () => {
    const original = request();
    const result = materializeRequestMutations({ request: original, endpoint: endpoint() }, plan({
      id: "remove-query",
      kind: "remove",
      target: { location: "query", name: "q ü" },
    }));
    expect(result).toMatchObject({
      supported: true,
      appliedMutationIds: ["remove-query"],
    });
    if (!result.supported) throw new Error(result.reason);
    expect(result.request.url).toBe("https://api.example.test/users/42?tag=one&tag=two");
    expect(original).toEqual(request());
  });

  test.each([
    ["remove", { path: ["profile", "name"] }, undefined, { profile: { age: 42 }, tags: ["one", "two"] }],
    ["set", { path: ["profile", "age"] }, 7, { profile: { age: 7, name: "Ada" }, tags: ["one", "two"] }],
    ["null", { path: ["profile", "name"] }, undefined, { profile: { age: 42, name: null }, tags: ["one", "two"] }],
    ["empty", { path: ["profile", "name"] }, undefined, { profile: { age: 42, name: "" }, tags: ["one", "two"] }],
    ["empty", { path: ["profile"] }, undefined, { profile: {}, tags: ["one", "two"] }],
    ["empty", { path: ["tags"] }, undefined, { profile: { age: 42, name: "Ada" }, tags: [] }],
    ["whitespace", { path: ["profile", "name"] }, undefined, { profile: { age: 42, name: "   " }, tags: ["one", "two"] }],
    ["wrong-type", { path: ["profile", "age"] }, undefined, { profile: { age: "not-an-integer", name: "Ada" }, tags: ["one", "two"] }],
    ["invalid-format", { path: ["profile", "name"] }, undefined, { profile: { age: 42, name: "not-an-email" }, tags: ["one", "two"] }],
    ["outside-enum", { path: ["profile", "name"] }, undefined, { profile: { age: 42, name: "__contract_tester_outside_enum__" }, tags: ["one", "two"] }],
    ["below-min", { path: ["profile", "age"] }, undefined, { profile: { age: 0, name: "Ada" }, tags: ["one", "two"] }],
    ["above-max", { path: ["profile", "age"] }, undefined, { profile: { age: 121, name: "Ada" }, tags: ["one", "two"] }],
    ["pattern-mismatch", { path: ["profile", "name"] }, undefined, { profile: { age: 42, name: "__contract_tester_pattern_mismatch__" }, tags: ["one", "two"] }],
    ["duplicate-array", { path: ["tags"] }, undefined, { profile: { age: 42, name: "Ada" }, tags: ["one", "two", "one"] }],
  ] as const)("applies the %s body mutation structurally", (kind, target, value, expected) => {
    const mutation = {
      id: `body-${kind}`,
      kind,
      target: { location: "body" as const, path: [...target.path] },
      ...(value === undefined ? {} : { value }),
    } as RequestMutationPlan["mutations"][number];
    const result = materializeRequestMutations({ request: request(), endpoint: endpoint() }, plan(mutation));
    if (!result.supported) throw new Error(result.reason);
    expect(JSON.parse(result.request.body ?? "null")).toEqual(expected);
  });

  test("adds a schema-forbidden additional property to an existing object", () => {
    const result = materializeRequestMutations({ request: request(), endpoint: endpoint() }, plan({
      id: "extra",
      kind: "additional-property",
      target: { location: "body", path: ["profile"] },
      property: "extra ü",
      value: true,
    }));
    if (!result.supported) throw new Error(result.reason);
    expect(JSON.parse(result.request.body ?? "null").profile).toEqual({
      age: 42, name: "Ada", "extra ü": true,
    });
  });

  test("rejects a declared name for an additional-property probe", () => {
    const result = materializeRequestMutations({ request: request(), endpoint: endpoint() }, plan({
      id: "declared-extra", kind: "additional-property",
      target: { location: "body", path: ["profile"] }, property: "name", value: "replacement",
    }));
    expect(result).toMatchObject({ supported: false });
    if (!result.supported) expect(result.reason).toContain("not declared");
  });

  test("targets an exact array index in a JSON body", () => {
    const result = materializeRequestMutations({ request: request(), endpoint: endpoint() }, plan({
      id: "array-index", kind: "set", target: { location: "body", path: ["tags", 1] }, value: "二",
    }));
    if (!result.supported) throw new Error(result.reason);
    expect(JSON.parse(result.request.body ?? "null").tags).toEqual(["one", "二"]);
  });

  test.each([
    [{ ...request(), body: "{" }, "request body is malformed JSON"],
    [{ ...request(), body: JSON.stringify({ profile: { age: 42 }, tags: [] }) }, "body target is stale or missing"],
  ])("rejects malformed or missing body targets", (rawRequest, reason) => {
    const result = materializeRequestMutations({ request: rawRequest, endpoint: endpoint() }, plan({
      id: "body-missing",
      kind: "remove",
      target: { location: "body", path: ["profile", "name"] },
    }));
    expect(result).toMatchObject({ supported: false });
    if (!result.supported) expect(result.reason).toContain(reason);
  });

  test("targets one duplicate query occurrence without disturbing order", () => {
    const result = materializeRequestMutations({ request: request(), endpoint: endpoint() }, plan({
      id: "second-tag",
      kind: "set",
      target: { location: "query", name: "tag", occurrence: 1 },
      value: "changed ü",
    }));
    if (!result.supported) throw new Error(result.reason);
    expect(result.request.url).toContain("tag=one&tag=changed+%C3%BC&q+%C3%BC=hello");
  });

  test("duplicates a described unique array query value", () => {
    const result = materializeRequestMutations({ request: request(), endpoint: endpoint() }, plan({
      id: "duplicate-tag",
      kind: "duplicate-array",
      target: { location: "query", name: "tag" },
    }));
    if (!result.supported) throw new Error(result.reason);
    expect(new URL(result.request.url).searchParams.getAll("tag")).toEqual(["one", "two", "one"]);
  });

  test("sets an exploded query array without losing duplicate-key encoding", () => {
    const definition = endpoint();
    const mutationPlan = plan({
      id: "set-tags", kind: "set", target: { location: "query", name: "tag" }, value: ["✓", "two words"],
    });
    const endpointSnapshot = structuredClone(definition);
    const planSnapshot = structuredClone(mutationPlan);
    const result = materializeRequestMutations({ request: request(), endpoint: definition }, mutationPlan);
    if (!result.supported) throw new Error(result.reason);
    expect(new URL(result.request.url).searchParams.getAll("tag")).toEqual(["✓", "two words"]);
    expect(definition).toEqual(endpointSnapshot);
    expect(mutationPlan).toEqual(planSnapshot);
  });

  test("represents an empty exploded query array by removing every occurrence", () => {
    const result = materializeRequestMutations({ request: request(), endpoint: endpoint() }, plan({
      id: "empty-tags", kind: "empty", target: { location: "query", name: "tag" },
    }));
    if (!result.supported) throw new Error(result.reason);
    expect(new URL(result.request.url).searchParams.has("tag")).toBe(false);
  });

  test.each([
    [{ type: "string", minLength: 2, maxLength: 3 }, "ab", "below-min", "x"],
    [{ type: "string", minLength: 2, maxLength: 3 }, "ab", "above-max", "xxxx"],
    [{ type: "array", minItems: 2, maxItems: 2 }, [1, 2], "below-min", [null]],
    [{ type: "array", minItems: 2, maxItems: 2 }, [1, 2], "above-max", [null, null, null]],
    [{ type: "object", minProperties: 2, maxProperties: 1 }, { a: 1, b: 2 }, "below-min", { mutation_property_0: null }],
    [{ type: "object", minProperties: 1, maxProperties: 1 }, { a: 1 }, "above-max", { mutation_property_0: null, mutation_property_1: null }],
  ] as const)("derives string/array/object structural boundaries", (schema, body, kind, expected) => {
    const definition = endpoint({ requestBodyDefinition: { required: true, schema } });
    const result = materializeRequestMutations({
      request: { ...request(), body: JSON.stringify(body) }, endpoint: definition,
    }, plan({ id: `boundary-${kind}`, kind, target: { location: "body", path: [] } }));
    if (!result.supported) throw new Error(result.reason);
    expect(JSON.parse(result.request.body ?? "null")).toEqual(expected);
  });

  test("preserves non-exploded array query serialization", () => {
    const definition = endpoint({
      queryParams: [{
        name: "tag", value: "[\"one\",\"two\"]", required: false,
        enabled: true, style: "pipeDelimited", explode: false,
      }],
    });
    const raw = { ...request(), url: "https://api.example.test/users/42?tag=one%7Ctwo" };
    const result = materializeRequestMutations({ request: raw, endpoint: definition }, plan({
      id: "duplicate-pipe", kind: "duplicate-array", target: { location: "query", name: "tag" },
    }));
    if (!result.supported) throw new Error(result.reason);
    expect(new URL(result.request.url).searchParams.get("tag")).toBe("one|two|one");
  });

  test.each([
    ["header", "X-Mode", "set", "fast", "fast"],
    ["header", "X-Mode", "outside-enum", undefined, "__contract_tester_outside_enum__"],
    ["cookie", "theme", "set", "light ü", "light ü"],
  ] as const)("applies %s %s mutation", (location, name, kind, value, expected) => {
    const mutation = {
      id: `${location}-${kind}`,
      kind,
      target: { location, name },
      ...(value === undefined ? {} : { value }),
    } as RequestMutationPlan["mutations"][number];
    const result = materializeRequestMutations({ request: request(), endpoint: endpoint() }, plan(mutation));
    if (!result.supported) throw new Error(result.reason);
    if (location === "header") expect(result.request.headers["X-Mode"]).toBe(expected);
    else expect(result.request.headers.Cookie).toContain(`theme=${encodeURIComponent(expected)}`);
  });

  test.each([
    ["header", "X-Mode", "X-Mode"],
    ["cookie", "theme", "theme="],
  ] as const)("removes a non-credential %s target", (location, name, absent) => {
    const result = materializeRequestMutations({ request: request(), endpoint: endpoint() }, plan({
      id: `remove-${location}`, kind: "remove", target: { location, name },
    }));
    if (!result.supported) throw new Error(result.reason);
    expect(JSON.stringify(result.request.headers)).not.toContain(absent);
  });

  test("sets and removes an exact templated path segment with URL encoding", () => {
    const changed = materializeRequestMutations({ request: request(), endpoint: endpoint() }, plan({
      id: "path-set",
      kind: "set",
      target: { location: "path", name: "id" },
      value: "✓ /",
    }));
    if (!changed.supported) throw new Error(changed.reason);
    expect(changed.request.url).toContain("/users/%E2%9C%93%20%2F?");

    const removed = materializeRequestMutations({ request: request(), endpoint: endpoint() }, plan({
      id: "path-remove", kind: "remove", target: { location: "path", name: "id" },
    }));
    if (!removed.supported) throw new Error(removed.reason);
    expect(removed.request.url).toContain("/users?");
  });

  test("requires explicit allowlists for method and content-type probes", () => {
    const methodMutation = { id: "method", kind: "set", target: { location: "method" }, value: "GET" } as const;
    const denied = materializeRequestMutations({ request: request(), endpoint: endpoint() }, plan(methodMutation));
    expect(denied).toMatchObject({ supported: false });
    const allowedPlan: RequestMutationPlan = {
      version: 1,
      mutations: [
        { id: "remove-body", kind: "remove", target: { location: "body", path: [] } },
        methodMutation,
      ],
      safePolicy: { methodProbe: { allowedMethods: ["GET"] } },
    };
    const allowed = materializeRequestMutations({ request: request(), endpoint: endpoint() }, allowedPlan);
    expect(allowed).toMatchObject({ supported: true, request: { method: "GET", body: undefined } });

    const mediaPlan: RequestMutationPlan = {
      version: 1,
      mutations: [{
        id: "media", kind: "set", target: { location: "content-type" }, value: "application/problem+json",
      }],
      safePolicy: { contentTypeProbe: { allowedMediaTypes: ["application/problem+json"] } },
    };
    const media = materializeRequestMutations({ request: request(), endpoint: endpoint() }, mediaPlan);
    expect(media).toMatchObject({
      supported: true,
      request: { headers: { "content-type": "application/problem+json" } },
    });
  });

  test.each([
    [{ id: "auth-header", kind: "remove", target: { location: "header", name: "Authorization" } }, "credential targets"],
    [{ id: "auth-query", kind: "set", target: { location: "query", name: "access_token" }, value: "x" }, "credential targets"],
    [{ id: "auth-cookie", kind: "remove", target: { location: "cookie", name: "session" } }, "credential targets"],
    [{ id: "secret-value", kind: "set", target: { location: "header", name: "X-Mode" }, value: "runtime-secret" }, "configured secrets"],
    [{ id: "encoded-secret", kind: "set", target: { location: "query", name: "q ü" }, value: "runtime%2Dsecret" }, "configured secrets"],
    [{ id: "line-break", kind: "set", target: { location: "header", name: "X-Mode" }, value: "safe\r\ninjected" }, "line breaks"],
  ] as const)("rejects credential and secret mutation boundaries", (mutation, reason) => {
    const result = materializeRequestMutations({
      request: request(), endpoint: endpoint(), secretValues: ["runtime-secret"],
    }, plan(mutation as RequestMutationPlan["mutations"][number]));
    expect(result).toMatchObject({ supported: false });
    if (!result.supported) expect(result.reason).toContain(reason);
  });

  test("rejects nonstandard targets whose resolved values contain configured secrets", () => {
    const secret = "s3cr et";
    const cases = [
      {
        endpoint: endpoint({ parameterDefinitions: [{ name: "X-Custom", location: "header", required: false, schema: { type: "string" } }] }),
        request: { ...request(), headers: { ...request().headers, "X-Custom": secret } },
        mutation: { id: "custom-header", kind: "remove", target: { location: "header", name: "X-Custom" } },
      },
      {
        endpoint: endpoint({ parameterDefinitions: [{ name: "custom", location: "query", required: false, schema: { type: "string" } }] }),
        request: { ...request(), url: `https://api.example.test/users/42?custom=${encodeURIComponent(secret)}` },
        mutation: { id: "custom-query", kind: "empty", target: { location: "query", name: "custom" } },
      },
      {
        endpoint: endpoint({ parameterDefinitions: [{ name: "custom", location: "cookie", required: false, schema: { type: "string" } }] }),
        request: { ...request(), headers: { ...request().headers, Cookie: `custom=${encodeURIComponent(secret)}` } },
        mutation: { id: "custom-cookie", kind: "remove", target: { location: "cookie", name: "custom" } },
      },
      {
        endpoint: endpoint({ requestBodyDefinition: { required: true, schema: { type: "object", properties: { custom: { type: "string" } } } } }),
        request: { ...request(), body: JSON.stringify({ custom: secret }) },
        mutation: { id: "custom-body", kind: "empty", target: { location: "body", path: ["custom"] } },
      },
    ];
    for (const item of cases) {
      const result = materializeRequestMutations({
        request: item.request, endpoint: item.endpoint, secretValues: [secret],
      }, plan(item.mutation as RequestMutationPlan["mutations"][number]));
      expect(result, item.mutation.id).toMatchObject({ supported: false });
      if (!result.supported) expect(result.reason).toContain("credential targets");
    }
  });

  test("composes ordered mutations and rejects overlapping targets", () => {
    const composed = materializeRequestMutations({ request: request(), endpoint: endpoint() }, plan(
      { id: "query", kind: "remove", target: { location: "query", name: "q ü" } },
      { id: "age", kind: "set", target: { location: "body", path: ["profile", "age"] }, value: 9 },
    ));
    expect(composed).toMatchObject({ supported: true, appliedMutationIds: ["query", "age"] });
    if (!composed.supported) throw new Error(composed.reason);
    expect(JSON.parse(composed.request.body ?? "null").profile.age).toBe(9);

    const conflicts = [
      plan(
        { id: "all", kind: "remove", target: { location: "query", name: "tag" } },
        { id: "one", kind: "set", target: { location: "query", name: "tag", occurrence: 0 }, value: "x" },
      ),
      plan(
        { id: "media", kind: "set", target: { location: "content-type" }, value: "text/plain" },
        { id: "header", kind: "remove", target: { location: "header", name: "Content-Type" } },
      ),
      plan(
        { id: "parent", kind: "empty", target: { location: "body", path: ["profile"] } },
        { id: "child", kind: "remove", target: { location: "body", path: ["profile", "age"] } },
      ),
      plan(
        { id: "numeric", kind: "set", target: { location: "body", path: ["tags", 0] }, value: "x" },
        { id: "string-alias", kind: "remove", target: { location: "body", path: ["tags", "0"] } },
      ),
    ];
    for (const conflict of conflicts) {
      const normalized = normalizeRequestMutationPlan(conflict);
      expect(normalized).toMatchObject({ ok: false });
      if (!normalized.ok) expect(normalized.reason).toContain("conflicts");
    }
  });

  test.each([
    [{ version: 2, mutations: [] }, "version"],
    [{ version: 1, mutations: [{ id: "unknown", kind: "explode", target: { location: "query", name: "q ü" } }] }, "kind"],
    [plan({ id: "unsafe", kind: "remove", target: { location: "body", path: ["__proto__"] } }), "safe"],
    [plan(
      { id: "same", kind: "remove", target: { location: "query", name: "q ü" } },
      { id: "same", kind: "remove", target: { location: "header", name: "X-Mode" } },
    ), "unique"],
    [{ version: 1, mutations: Array.from({ length: 21 }, (_, index) => ({
      id: `m-${index}`, kind: "remove", target: { location: "query", name: `q-${index}` },
    })) }, "20"],
    [plan({ id: "large", kind: "set", target: { location: "body", path: ["profile", "name"] }, value: "x".repeat(16_385) }), "byte"],
    [plan({ id: "secret-template", kind: "set", target: { location: "body", path: ["profile", "name"] }, value: "{{secret.apiKey}}" }), "secret templates"],
  ])("rejects malformed, unsafe, conflicting, or over-limit plans", (input, reason) => {
    const normalized = normalizeRequestMutationPlan(input);
    expect(normalized).toMatchObject({ ok: false });
    if (!normalized.ok) expect(normalized.reason.toLowerCase()).toContain(reason.toLowerCase());
  });

  test("rejects deeply nested values and prototype body credential targets", () => {
    let value: unknown = "leaf";
    for (let index = 0; index < 18; index += 1) value = { nested: value };
    expect(normalizeRequestMutationPlan(plan({
      id: "deep", kind: "set", target: { location: "body", path: ["profile", "name"] }, value: value as never,
    }))).toMatchObject({ ok: false });

    const securedEndpoint = endpoint({
      requestBodyDefinition: {
        required: true,
        schema: { type: "object", properties: { password: { type: "string" } } },
      },
    });
    const securedRequest = { ...request(), body: JSON.stringify({ password: "existing-secret" }) };
    const result = materializeRequestMutations({ request: securedRequest, endpoint: securedEndpoint }, plan({
      id: "password", kind: "empty", target: { location: "body", path: ["password"] },
    }));
    expect(result).toMatchObject({ supported: false });
    if (!result.supported) expect(result.reason).toContain("credential targets");
  });

  test("contains throwing malformed plan objects instead of propagating", () => {
    const malformed = Object.defineProperty({}, "version", {
      enumerable: true,
      get() { throw new Error("getter exploded"); },
    });
    expect(() => normalizeRequestMutationPlan(malformed)).not.toThrow();
    expect(normalizeRequestMutationPlan(malformed)).toMatchObject({ ok: false });
    const malformedRequest = { ...request(), headers: null } as unknown as TestRequestRecord;
    expect(() => materializeRequestMutations({
      request: malformedRequest, endpoint: endpoint(),
    }, plan({ id: "q", kind: "remove", target: { location: "query", name: "q ü" } }))).not.toThrow();
    expect(materializeRequestMutations({
      request: malformedRequest, endpoint: endpoint(),
    }, plan({ id: "q", kind: "remove", target: { location: "query", name: "q ü" } }))).toMatchObject({ supported: false });
  });

  test("rejects missing bodies and bounded output overflow", () => {
    const missing = materializeRequestMutations({
      request: { ...request(), body: undefined }, endpoint: endpoint(),
    }, plan({ id: "missing", kind: "empty", target: { location: "body", path: ["profile"] } }));
    expect(missing).toMatchObject({ supported: false });
    if (!missing.supported) expect(missing.reason).toContain("no body");

    const oversized = materializeRequestMutations({
      request: { ...request(), body: JSON.stringify({
        profile: { age: 42, name: "Ada" }, tags: ["one"], padding: "x".repeat(1_048_576),
      }) },
      endpoint: endpoint(),
    }, plan({ id: "age", kind: "set", target: { location: "body", path: ["profile", "age"] }, value: 8 }));
    expect(oversized).toMatchObject({ supported: false });
    if (!oversized.supported) expect(oversized.reason).toContain("body exceeds the byte limit");

    const longValue = "x".repeat(16_000);
    const oversizedUrl = materializeRequestMutations({ request: request(), endpoint: endpoint() }, plan(
      { id: "long-q", kind: "set", target: { location: "query", name: "q ü" }, value: longValue },
      { id: "long-tags", kind: "set", target: { location: "query", name: "tag" }, value: longValue },
    ));
    expect(oversizedUrl).toMatchObject({ supported: false });
    if (!oversizedUrl.supported) expect(oversizedUrl.reason).toContain("URL exceeds the byte limit");
  });

  test("enforces path, plan, header, and array limits", () => {
    const deepPath = normalizeRequestMutationPlan(plan({
      id: "deep-path", kind: "remove",
      target: { location: "body", path: Array.from({ length: 33 }, () => "nested") },
    }));
    expect(deepPath).toMatchObject({ ok: false });

    const largePlan = normalizeRequestMutationPlan(plan(...Array.from({ length: 5 }, (_, index) => ({
      id: `large-${index}`, kind: "set" as const,
      target: { location: "body" as const, path: [`property-${index}`] },
      value: "x".repeat(15_000),
    }))));
    expect(largePlan).toMatchObject({ ok: false });
    if (!largePlan.ok) expect(largePlan.reason).toContain("plan");

    const headerCount = materializeRequestMutations({
      request: { ...request(), headers: Object.fromEntries(Array.from({ length: 201 }, (_, index) => [`x-${index}`, "v"])) },
      endpoint: endpoint(),
    }, plan({ id: "q", kind: "remove", target: { location: "query", name: "q ü" } }));
    expect(headerCount).toMatchObject({ supported: false });
    if (!headerCount.supported) expect(headerCount.reason).toContain("count limit");

    const headerBytes = materializeRequestMutations({
      request: { ...request(), headers: { "X-Mode": "x".repeat(16_385) } }, endpoint: endpoint(),
    }, plan({ id: "q", kind: "remove", target: { location: "query", name: "q ü" } }));
    expect(headerBytes).toMatchObject({ supported: false });
    if (!headerBytes.supported) expect(headerBytes.reason).toContain("header exceeds the byte limit");

    const arrayLimit = materializeRequestMutations({
      request: { ...request(), body: JSON.stringify({ profile: { age: 42, name: "Ada" }, tags: Array(10_000).fill("x") }) },
      endpoint: endpoint(),
    }, plan({ id: "duplicate", kind: "duplicate-array", target: { location: "body", path: ["tags"] } }));
    expect(arrayLimit).toMatchObject({ supported: false });
    if (!arrayLimit.supported) expect(arrayLimit.reason).toContain("item limit");
  });

  test("rejects an unrepresentable wrong-type string wire probe", () => {
    const result = materializeRequestMutations({ request: request(), endpoint: endpoint() }, plan({
      id: "wrong-wire", kind: "wrong-type", target: { location: "query", name: "q ü" },
    }));
    expect(result).toMatchObject({ supported: false });
    if (!result.supported) expect(result.reason).toContain("cannot be represented");
  });

  test("does not pretend a no-op mutation ran", () => {
    const result = materializeRequestMutations({
      request: { ...request(), body: JSON.stringify({ profile: { age: 42, name: null }, tags: [] }) },
      endpoint: endpoint(),
    }, plan({ id: "already-null", kind: "null", target: { location: "body", path: ["profile", "name"] } }));
    expect(result).toMatchObject({ supported: false });
    if (!result.supported) expect(result.reason).toContain("no structural change");
  });

  test.each([
    [{ id: "unknown", kind: "remove", target: { location: "query", name: "unknown" } }, "not described"],
    [{ id: "stale", kind: "remove", target: { location: "query", name: "q ü", occurrence: 5 } }, "occurrence"],
    [{ id: "constraint", kind: "above-max", target: { location: "query", name: "q ü" } }, "maxLength"],
  ] as const)("returns stable reasons for unknown, stale, and unsupported constraints", (mutation, reason) => {
    const result = materializeRequestMutations({ request: request(), endpoint: endpoint() }, plan(
      mutation as RequestMutationPlan["mutations"][number]
    ));
    expect(result).toMatchObject({ supported: false });
    if (!result.supported) {
      expect(result.mutationId).toBe(mutation.id);
      expect(result.reason).toContain(reason);
    }
  });

  test("preserves legacy variants and rejects ambiguous legacy-plus-plan input", () => {
    const legacy = materializeRequestVariant(request(), "default");
    expect(legacy).toMatchObject({ supported: true, request: request() });
    const ambiguous = materializeRequestVariant({
      request: request(), endpoint: endpoint(), auth: { headerNames: ["authorization"] },
    }, "without-auth", plan({
      id: "query", kind: "remove", target: { location: "query", name: "q ü" },
    }));
    expect(ambiguous).toEqual({
      supported: false,
      reason: "Structural mutation plans cannot be combined with a non-default legacy request variant",
    });
  });
});
