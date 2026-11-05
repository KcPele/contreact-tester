import { describe, expect, it } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { filterEndpoints } from "./use-endpoint-filter";

const endpoint = (id: string, method: EndpointConfig["method"], url: string, name = url): EndpointConfig => ({ id, method, url, name, body: "" });
const list = [endpoint("1", "GET", "/auth/me"), endpoint("2", "POST", "/auth/login", "Sign in"), endpoint("3", "GET", "/setup/status")];

describe("filterEndpoints", () => {
  it("matches name, url and method, case-insensitively", () => {
    expect(filterEndpoints(list, "AUTH", "ALL").map((entry) => entry.id)).toEqual(["1", "2"]);
    expect(filterEndpoints(list, "sign in", "ALL").map((entry) => entry.id)).toEqual(["2"]);
    expect(filterEndpoints(list, "", "GET").map((entry) => entry.id)).toEqual(["1", "3"]);
    expect(filterEndpoints(list, "auth", "GET").map((entry) => entry.id)).toEqual(["1"]);
  });
});
