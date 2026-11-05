import { describe, expect, test } from "vitest";
import { parseOpenApiText } from "./parse";
import { applyOpenApiImport, planOpenApiImport } from "./plan";
import { summarizeSpecRefresh } from "./refresh";

function spec(paths: Record<string, unknown>) {
  return parseOpenApiText(JSON.stringify({ openapi: "3.0.3", info: { title: "Refresh API" }, paths }));
}

const ok = { responses: { "200": { description: "OK" } } };

describe("summarizeSpecRefresh", () => {
  test("splits a re-fetch into added, changed, unchanged and removed", () => {
    const v1 = spec({ "/items": { get: ok }, "/users": { get: ok }, "/legacy": { get: ok } });
    const first = planOpenApiImport(v1, "b1", []);
    let id = 0;
    const imported = applyOpenApiImport([], first, new Set(first.actions.map((action) => action.key)), new Set(), () => `e${++id}`).endpoints;

    const v2 = spec({
      "/items": { get: ok },
      "/users": { get: { ...ok, summary: "List users, now documented" } },
      "/orders": { post: ok },
    });
    const summary = summarizeSpecRefresh(planOpenApiImport(v2, "b1", imported), imported);

    expect(summary.added).toEqual(["POST /orders"]);
    expect(summary.changed).toEqual(["GET /users"]);
    expect(summary.unchanged).toEqual(["GET /items"]);
    expect(summary.removed.map((endpoint) => endpoint.url)).toEqual(["/legacy"]);
    expect(summary.conflicts).toEqual([]);
  });

  test("ignores endpoints of other backends and other specs", () => {
    const v1 = spec({ "/a": { get: ok } });
    const first = planOpenApiImport(v1, "b1", []);
    const imported = applyOpenApiImport([], first, new Set(["GET /a"]), new Set(), () => "x").endpoints;
    const summary = summarizeSpecRefresh(planOpenApiImport(spec({ "/b": { get: ok } }), "b2", imported), imported);
    expect(summary.removed).toEqual([]);
  });
});
