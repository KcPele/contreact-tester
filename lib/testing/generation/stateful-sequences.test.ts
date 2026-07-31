import { describe, expect, it } from "vitest";
import type { EndpointConfig, HttpMethod } from "@/lib/endpoints/types";
import { workflowDefinitionSchema } from "../workflow-definitions";
import { normalizeAssertion } from "../assertion-normalization";
import { identifierFieldFor, singularize, variableNameFor } from "./stateful-naming";
import {
  detectStatefulResources,
  generateStatefulSequences,
  describeSequence,
} from "./stateful-sequences";

function endpoint(
  id: string,
  method: HttpMethod,
  url: string,
  overrides: Partial<EndpointConfig> = {}
): EndpointConfig {
  return { id, name: `${method} ${url}`, method, url, body: "", ...overrides };
}

const createdSchema = {
  type: "object",
  properties: { id: { type: "integer" }, title: { type: "string" } },
};

function postsEndpoints(): EndpointConfig[] {
  return [
    endpoint("e-list", "GET", "/posts"),
    endpoint("e-create", "POST", "/posts", {
      responseDefinitions: [{ status: "201", description: "Created", schema: createdSchema }],
    }),
    endpoint("e-read", "GET", "/posts/{id}", {
      responseDefinitions: [
        { status: "200", description: "ok", schema: createdSchema },
        { status: "404", description: "missing" },
      ],
    }),
    endpoint("e-update", "PATCH", "/posts/{id}", {
      responseDefinitions: [{ status: "200", description: "ok" }],
    }),
    endpoint("e-delete", "DELETE", "/posts/{id}", {
      responseDefinitions: [{ status: "204", description: "gone" }],
    }),
  ];
}

describe("naming", () => {
  it("singularizes the common shapes", () => {
    expect(singularize("posts")).toBe("post");
    expect(singularize("categories")).toBe("category");
    expect(singularize("addresses")).toBe("address");
    expect(singularize("people")).toBe("person");
    expect(singularize("status")).toBe("status");
  });

  it("builds a variable name the workflow schema accepts", () => {
    expect(variableNameFor({ singular: "post" }, "id")).toBe("createdPostId");
    expect(variableNameFor({ singular: "order-line" }, "order_id")).toBe(
      "createdOrderLineOrderId"
    );
  });

  it("prefers the path parameter's own name, then id, then a lookalike", () => {
    const withSlug = endpoint("e", "POST", "/posts", {
      responseDefinitions: [
        {
          status: "201",
          description: "Created",
          schema: { type: "object", properties: { slug: {}, postId: {} } },
        },
      ],
    });
    expect(identifierFieldFor(withSlug, "slug")).toEqual({ field: "slug", inferred: false });
    expect(identifierFieldFor(withSlug, "id")).toEqual({ field: "postId", inferred: false });
    expect(identifierFieldFor(endpoint("e", "POST", "/posts"), "id")).toEqual({
      field: "id",
      inferred: true,
    });
  });
});

describe("resource detection", () => {
  it("pairs a collection with its item path", () => {
    const resources = detectStatefulResources(postsEndpoints());
    expect(resources).toHaveLength(1);
    expect(resources[0]).toMatchObject({
      collectionPath: "/posts",
      itemPath: "/posts/{id}",
      identifierParam: "id",
      singular: "post",
    });
  });

  it("groups a nested collection under its own path", () => {
    const resources = detectStatefulResources([
      endpoint("a", "POST", "/posts/{postId}/comments"),
      endpoint("b", "GET", "/posts/{postId}/comments/{commentId}"),
    ]);
    expect(resources.map((entry) => entry.collectionPath)).toEqual([
      "/posts/{postId}/comments",
    ]);
    expect(resources[0].identifierParam).toBe("commentId");
  });

  it("ignores a path whose parent segment is itself a template", () => {
    expect(detectStatefulResources([endpoint("a", "GET", "/{tenant}/{id}")])).toEqual([]);
  });

  it("tolerates an absolute URL and a trailing slash", () => {
    const resources = detectStatefulResources([
      endpoint("a", "POST", "https://api.example.com/v1/posts/"),
      endpoint("b", "GET", "https://api.example.com/v1/posts/{id}?draft=1"),
    ]);
    expect(resources[0].collectionPath).toBe("/v1/posts");
  });
});

describe("sequence generation", () => {
  it("produces an ordered create-read-update-delete workflow", () => {
    const { plans } = generateStatefulSequences({
      backendId: "backend-1",
      endpoints: postsEndpoints(),
    });
    expect(plans).toHaveLength(1);
    expect(describeSequence(plans[0])).toEqual([
      "test: Create post",
      "test: Read the created post",
      "test: Update the created post",
      "teardown: Delete the created post",
      "teardown: The deleted post is gone",
    ]);
    expect(plans[0].workflow.name).toBe("Post lifecycle");
  });

  it("extracts the identifier once and binds it into every later path", () => {
    const [plan] = generateStatefulSequences({
      backendId: "backend-1",
      endpoints: postsEndpoints(),
    }).plans;
    expect(plan.variable).toBe("createdPostId");
    const [createStep, ...rest] = plan.workflow.steps;
    expect(createStep.extractions).toEqual([
      expect.objectContaining({ variable: "createdPostId", source: { kind: "body", path: "id" } }),
    ]);
    expect(rest.every((entry) => entry.extractions.length === 0)).toBe(true);
    const readCase = plan.testCases.find((entry) => entry.name.startsWith("Read"));
    expect(readCase?.requestMutationPlan?.mutations[0]).toMatchObject({
      kind: "set",
      target: { location: "path", name: "id" },
      value: "{{runtime.createdPostId}}",
    });
  });

  it("cleans up in teardown so a failure does not leak the resource", () => {
    const [plan] = generateStatefulSequences({
      backendId: "backend-1",
      endpoints: postsEndpoints(),
    }).plans;
    const deleteStep = plan.workflow.steps.find((entry) => entry.phase === "teardown");
    expect(deleteStep?.safeAfterCancellation).toBe(true);
    expect(plan.workflow.stopOnFailure).toBe(true);
  });

  it("guards later steps on the identifier actually existing", () => {
    const [plan] = generateStatefulSequences({
      backendId: "backend-1",
      endpoints: postsEndpoints(),
    }).plans;
    const readStep = plan.workflow.steps[1];
    expect(readStep.conditions).toEqual([
      expect.objectContaining({ source: "runtime", name: "createdPostId", operator: "exists" }),
    ]);
  });

  it("asserts the documented success statuses rather than a convention", () => {
    const [plan] = generateStatefulSequences({
      backendId: "backend-1",
      endpoints: postsEndpoints(),
    }).plans;
    const createCase = plan.testCases[0];
    expect(createCase.assertions[0]).toMatchObject({
      kind: "status-in",
      config: { statuses: [201] },
    });
  });

  it("produces assertions and a workflow the validators accept", () => {
    const [plan] = generateStatefulSequences({
      backendId: "backend-1",
      endpoints: postsEndpoints(),
    }).plans;
    for (const testCase of plan.testCases) {
      for (const assertion of testCase.assertions) {
        expect(normalizeAssertion(assertion).ok).toBe(true);
      }
    }
    expect(workflowDefinitionSchema.safeParse(plan.workflow).success).toBe(true);
  });

  it("is deterministic", () => {
    const first = generateStatefulSequences({ backendId: "b", endpoints: postsEndpoints() });
    const second = generateStatefulSequences({ backendId: "b", endpoints: postsEndpoints() });
    expect(first).toEqual(second);
  });
});

describe("what it refuses to generate", () => {
  it("skips a collection with no create", () => {
    const { plans, skipped } = generateStatefulSequences({
      backendId: "backend-1",
      endpoints: [endpoint("a", "GET", "/posts"), endpoint("b", "GET", "/posts/{id}")],
    });
    expect(plans).toEqual([]);
    expect(skipped[0].reason).toContain("No POST");
  });

  it("skips a create with no item operation to read it back", () => {
    const { skipped } = generateStatefulSequences({
      backendId: "backend-1",
      endpoints: [endpoint("a", "POST", "/posts")],
    });
    expect(skipped[0].reason).toContain("cannot be read back");
  });

  it("warns when the identifier had to be assumed", () => {
    const { plans } = generateStatefulSequences({
      backendId: "backend-1",
      endpoints: [
        endpoint("a", "POST", "/posts"),
        endpoint("b", "GET", "/posts/{id}", {
          responseDefinitions: [{ status: "200", description: "ok" }],
        }),
      ],
    });
    expect(plans[0].warnings[0]).toContain("assumed");
  });

  it("warns when there is no delete and when the read documents no 404", () => {
    const { plans } = generateStatefulSequences({
      backendId: "backend-1",
      endpoints: [
        endpoint("a", "POST", "/posts", {
          responseDefinitions: [{ status: "201", description: "Created", schema: createdSchema }],
        }),
        endpoint("b", "GET", "/posts/{id}", {
          responseDefinitions: [{ status: "200", description: "ok", schema: createdSchema }],
        }),
      ],
    });
    expect(plans[0].warnings.join(" ")).toContain("No DELETE");
    expect(describeSequence(plans[0])).toEqual(["test: Create post", "test: Read the created post"]);
  });
});
