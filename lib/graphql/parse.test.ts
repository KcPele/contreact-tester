import { describe, expect, it } from "vitest";
import { detectSpecFormat, parseAnySpecText } from "@/lib/swagger/parse-any-spec";
import {
  buildOperationDocument,
  graphQlAsSpec,
  parseGraphQlSchema,
  selectionSetFor,
} from "./parse";
import {
  createTraceContext,
  parseTraceparent,
  traceFromExchange,
  traceLink,
} from "@/lib/testing/tracing";

const schema = `
"""A post."""
type Post {
  id: ID!
  title: String!
  author: Author
}

type Author {
  id: ID!
  name: String!
}

type Query {
  post(id: ID!): Post
  posts(limit: Int = 10): [Post!]!
}

type Mutation {
  createPost(title: String!, draft: Boolean): Post!
}

type Subscription {
  postAdded: Post!
}
`;

describe("reading a GraphQL schema", () => {
  it("finds every root field and its arguments", () => {
    const parsed = parseGraphQlSchema(schema);
    expect(parsed.fields.map((field) => `${field.kind} ${field.name}`)).toEqual([
      "mutation createPost",
      "query post",
      "query posts",
      "subscription postAdded",
    ]);
    expect(parsed.fields.find((field) => field.name === "post")?.arguments).toEqual([
      { name: "id", type: "ID!", required: true },
    ]);
  });

  it("treats a trailing bang as required, which is what the rest of the tool means", () => {
    const parsed = parseGraphQlSchema(schema);
    const create = parsed.fields.find((field) => field.name === "createPost");
    expect(create?.arguments).toEqual([
      { name: "title", type: "String!", required: true },
      { name: "draft", type: "Boolean", required: false },
    ]);
  });

  it("warns that subscriptions cannot be executed over HTTP", () => {
    expect(parseGraphQlSchema(schema).warnings.join(" ")).toContain("Subscriptions");
  });

  it("honours a custom schema block", () => {
    const custom = parseGraphQlSchema(`
      schema { query: RootQuery }
      type RootQuery { ping: String! }
    `);
    expect(custom.fields).toEqual([
      { kind: "query", name: "ping", returnType: "String!", arguments: [] },
    ]);
  });

  it("refuses a document with no root fields", () => {
    expect(() => parseGraphQlSchema("type Post { id: ID! }")).toThrow();
  });
});

describe("generated operations", () => {
  const parsed = parseGraphQlSchema(schema);

  it("selects scalar leaves, because a bare object selection does not run", () => {
    expect(selectionSetFor("Post", parsed.types)).toBe(" { id title }");
    // One level only: guessing at nested selections produces queries that are
    // large, slow, and usually wrong.
    expect(selectionSetFor("Post", parsed.types)).not.toContain("author");
  });

  it("returns nothing for a scalar return type", () => {
    expect(selectionSetFor("String!", parsed.types)).toBe("");
  });

  it("builds a runnable document with variables", () => {
    const field = parsed.fields.find((entry) => entry.name === "post")!;
    expect(buildOperationDocument(field, parsed.types)).toBe(
      "query ($id: ID!) { post(id: $id) { id title } }"
    );
  });

  it("omits the variable clause when a field takes no arguments", () => {
    const custom = parseGraphQlSchema("type Query { ping: String! }");
    expect(buildOperationDocument(custom.fields[0], custom.types)).toBe("query { ping }");
  });
});

describe("presenting GraphQL as operations", () => {
  const spec = graphQlAsSpec(parseGraphQlSchema(schema));

  it("makes every field a POST to the same path", () => {
    expect(spec.operations.every((operation) => operation.method === "POST")).toBe(true);
    expect(new Set(spec.operations.map((operation) => operation.path))).toEqual(
      new Set(["/graphql"])
    );
  });

  it("ships a ready-made body with declared variables", () => {
    const post = spec.operations.find((operation) => operation.operationId === "post");
    const body = JSON.parse(post!.bodyTemplate) as { query: string; variables: unknown };
    expect(body.query).toContain("post(id: $id)");
    expect(body.variables).toEqual({ id: null });
  });

  it("says that a 200 does not mean success", () => {
    // The thing that surprises everyone: GraphQL answers 200 with an errors
    // array, so a status assertion alone proves nothing.
    const response = spec.operations[0].responses[0];
    expect(response.description).toContain("200 even when the operation failed");
    const schemaProperties = (response.schema as { properties: Record<string, unknown> })
      .properties;
    expect(Object.keys(schemaProperties)).toContain("errors");
  });
});

describe("format detection", () => {
  it("recognises GraphQL SDL and keeps it executable", () => {
    expect(detectSpecFormat(schema)).toBe("graphql");
    expect(parseAnySpecText(schema).documentationOnly).toBe(false);
  });

  it("still recognises the other formats", () => {
    expect(detectSpecFormat('{"asyncapi":"3.0.0","channels":{}}')).toBe("asyncapi");
    expect(detectSpecFormat('syntax = "proto3";')).toBe("protobuf");
    expect(detectSpecFormat('{"openapi":"3.1.0"}')).toBe("openapi");
  });
});

describe("trace correlation", () => {
  it("emits a valid W3C traceparent", () => {
    const context = createTraceContext();
    expect(context.traceparent).toMatch(/^00-[\da-f]{32}-[\da-f]{16}-01$/);
    expect(parseTraceparent(context.traceparent)?.traceId).toBe(context.traceId);
  });

  it("gives each request its own trace", () => {
    // A suite is not one distributed transaction, and grouping fifty unrelated
    // calls under one id makes every one of them harder to find.
    expect(createTraceContext().traceId).not.toBe(createTraceContext().traceId);
  });

  it("rejects malformed and all-zero ids", () => {
    expect(parseTraceparent("nonsense")).toBeUndefined();
    expect(
      parseTraceparent("00-00000000000000000000000000000000-0000000000000000-01")
    ).toBeUndefined();
  });

  it("prefers the trace the server echoed back", () => {
    const ours = createTraceContext();
    const theirs = createTraceContext();
    const resolved = traceFromExchange({
      requestHeaders: { traceparent: ours.traceparent },
      responseHeaders: { Traceparent: theirs.traceparent },
    });
    expect(resolved?.traceId).toBe(theirs.traceId);
  });

  it("falls back to ours when the server echoed nothing", () => {
    const ours = createTraceContext();
    expect(
      traceFromExchange({ requestHeaders: { traceparent: ours.traceparent } })?.traceId
    ).toBe(ours.traceId);
  });

  it("builds a link only from a template that uses the id", () => {
    const context = createTraceContext();
    expect(
      traceLink(context, { urlTemplate: "https://grafana.test/explore?traceId={traceId}", label: "Grafana" })
    ).toContain(context.traceId);
    expect(traceLink(context, { urlTemplate: "https://grafana.test", label: "x" })).toBeUndefined();
  });
});
