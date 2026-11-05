"use client";

import { useMemo, useState } from "react";
import type { EndpointConfig } from "@/lib/endpoints/types";

export const ENDPOINT_METHOD_FILTERS = ["ALL", "GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type EndpointMethodFilter = (typeof ENDPOINT_METHOD_FILTERS)[number];

export function filterEndpoints(
  endpoints: readonly EndpointConfig[],
  query: string,
  method: EndpointMethodFilter
): EndpointConfig[] {
  const needle = query.trim().toLowerCase();
  return endpoints.filter((endpoint) => {
    if (method !== "ALL" && endpoint.method !== method) return false;
    if (!needle) return true;
    return `${endpoint.method} ${endpoint.name} ${endpoint.url}`.toLowerCase().includes(needle);
  });
}

/** Search and method filter for long, imported endpoint lists. */
export function useEndpointFilter(endpoints: readonly EndpointConfig[]) {
  const [query, setQuery] = useState("");
  const [method, setMethod] = useState<EndpointMethodFilter>("ALL");
  const visible = useMemo(() => filterEndpoints(endpoints, query, method), [endpoints, query, method]);
  return { query, setQuery, method, setMethod, visible };
}
