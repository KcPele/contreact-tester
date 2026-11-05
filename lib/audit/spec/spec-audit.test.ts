import { describe, expect, it } from "vitest";
import { parseOpenApiText } from "@/lib/swagger/parse";
import { runSpecAudit } from "./spec-audit";
import { walkSchema } from "./schema-walk";

const weak = parseOpenApiText(JSON.stringify({
  openapi: "3.0.3",
  info: { title: "Weak API" },
  servers: [{ url: "http://api.weak.dev" }],
  paths: {
    "/users/{userId}": {
      get: {
        parameters: [
          { name: "userId", in: "path", required: true, schema: { type: "integer" } },
          { name: "access_token", in: "query", schema: { type: "string" } },
        ],
        responses: { "200": { description: "OK" } },
      },
    },
    "/orders": {
      post: {
        requestBody: { content: { "application/json": { schema: { type: "object", properties: { note: { type: "string" }, items: { type: "array", items: { type: "integer" } } } } } } },
        responses: { "201": { description: "Created" } },
      },
    },
  },
}));

const strong = parseOpenApiText(JSON.stringify({
  openapi: "3.0.3",
  info: { title: "Strong API" },
  servers: [{ url: "https://api.strong.dev" }],
  components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } } },
  security: [{ bearer: [] }],
  paths: {
    "/orders": {
      post: {
        requestBody: { content: { "application/json": { schema: { type: "object", additionalProperties: false, properties: { id: { type: "string", format: "uuid" }, qty: { type: "integer", maximum: 100 } } } } } },
        responses: {
          "201": { description: "Created", content: { "application/json": { schema: { type: "object", additionalProperties: false, properties: { id: { type: "string", format: "uuid" } } } } } },
          "401": { description: "No" }, "429": { description: "Slow down" },
        },
      },
    },
  },
}));

describe("runSpecAudit", () => {
  it("flags the classic contract weaknesses", () => {
    const report = runSpecAudit(weak);
    const titles = report.findings.map((finding) => finding.title);
    expect(titles).toContain("State-changing operation declares no security");
    expect(titles).toContain('Sensitive value "access_token" in the query string');
    expect(titles).toContain("Server declared over plain HTTP: http://api.weak.dev");
    expect(titles).toContain("Request objects accept unknown properties");
    expect(titles).toContain("Arrays without maxItems");
    expect(titles).toContain('Sequential identifier "userId"');
    expect(report.kind).toBe("spec");
    expect(report.requestsSent).toBe(0);
    expect(["D", "F"]).toContain(report.grade);
  });

  it("passes a well-constrained contract", () => {
    const report = runSpecAudit(strong);
    expect(report.findings.filter((finding) => finding.severity !== "info")).toEqual([]);
    expect(report.grade).toBe("A");
  });
});

describe("public auth endpoints", () => {
  it("does not flag login, refresh or password reset as missing security", () => {
    const spec = parseOpenApiText(JSON.stringify({
      openapi: "3.0.3", info: { title: "Auth" }, servers: [{ url: "https://a.dev" }],
      components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } } },
      paths: {
        "/auth/login": { post: { responses: { "200": { description: "ok" } } } },
        "/auth/password-reset-requests": { post: { responses: { "202": { description: "ok" } } } },
        "/auth/refresh": { post: { responses: { "200": { description: "ok" } } } },
        "/orders": { post: { responses: { "201": { description: "ok" } } } },
      },
    }));
    const auth = runSpecAudit(spec).findings.filter((finding) => finding.checkId === "spec-auth");
    expect(auth.filter((finding) => finding.severity === "high").map((finding) => finding.target)).toEqual(["POST /orders"]);
    expect(auth.filter((finding) => finding.title === "Public authentication endpoint")).toHaveLength(3);
  });
});

describe("walkSchema", () => {
  it("accepts bounded formats and recurses into compositions", () => {
    expect(walkSchema({ type: "string", format: "uuid" })).toEqual([]);
    expect(walkSchema({ allOf: [{ type: "string" }] }).map((issue) => issue.kind)).toEqual(["unbounded-string"]);
  });
});
