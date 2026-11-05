import { describe, expect, it } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { countCasesByEndpoint, endpointDisplayName, filterByCoverage } from "./test-case-coverage";

const endpoint = (id: string, method: string, url: string, name = `${method} ${url}`) =>
  ({ id, method, url, name }) as EndpointConfig;

describe("test case coverage", () => {
  const endpoints = [endpoint("a", "GET", "/a"), endpoint("b", "POST", "/b"), endpoint("c", "GET", "/c")];
  const counts = countCasesByEndpoint([{ endpointId: "a" }, { endpointId: "a" }, { endpointId: "c" }]);

  it("counts cases per endpoint", () => {
    expect(counts.get("a")).toBe(2);
    expect(counts.get("b")).toBeUndefined();
  });

  it("filters endpoints by whether they have tests", () => {
    expect(filterByCoverage(endpoints, counts, "all").map((e) => e.id)).toEqual(["a", "b", "c"]);
    expect(filterByCoverage(endpoints, counts, "covered").map((e) => e.id)).toEqual(["a", "c"]);
    expect(filterByCoverage(endpoints, counts, "uncovered").map((e) => e.id)).toEqual(["b"]);
  });

  it("hides names that only repeat the method and path", () => {
    expect(endpointDisplayName(endpoint("x", "GET", "/setup/status"))).toBeNull();
    expect(endpointDisplayName(endpoint("x", "GET", "/setup/status", "/setup/status"))).toBeNull();
    expect(endpointDisplayName(endpoint("x", "POST", "/setup/activate", "First launch"))).toBe("First launch");
  });
});
