"use client";

import { useMemo, useState } from "react";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { copyToClipboard } from "./use-ci-snippets";

export type MockProbeState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "ok"; code: number; body: string }
  | { status: "failed"; message: string };

/**
 * Drives the in-app mock panel: which paths it can serve, its base URL, and a
 * one-click probe so a user can see a real response without leaving the page.
 */
export function useMockServer(backendId: string) {
  const allEndpoints = useEndpointsStore((state) => state.endpoints);
  const defaultProfileId = useAuthStore((state) => state.defaultProfileId);
  const [probe, setProbe] = useState<MockProbeState>({ status: "idle" });
  const [query, setQuery] = useState("");

  const endpoints = useMemo(
    () => allEndpoints.filter(
      (endpoint) => (endpoint.backendId ?? defaultProfileId) === backendId
    ),
    [allEndpoints, backendId, defaultProfileId]
  );

  const baseUrl = useMemo(() => {
    const origin = typeof window === "undefined" ? "" : window.location.origin;
    return `${origin}/api/mock/${backendId}`;
  }, [backendId]);

  const documented = useMemo(
    () => endpoints.filter((endpoint) => (endpoint.responseDefinitions ?? []).length > 0),
    [endpoints]
  );

  function pathFor(url: string): string {
    const withoutQuery = url.split(/[?#]/, 1)[0];
    const absolute = withoutQuery.match(/^[a-z][a-z\d+.-]*:\/\/[^/]*(\/.*)?$/i);
    return absolute ? absolute[1] || "/" : withoutQuery || "/";
  }

  async function runProbe(path: string): Promise<void> {
    setProbe({ status: "checking" });
    try {
      const response = await fetch(`${baseUrl}${path}`, { credentials: "include" });
      const body = await response.text();
      setProbe({ status: "ok", code: response.status, body: body.slice(0, 2_000) });
    } catch (error) {
      setProbe({
        status: "failed",
        message: error instanceof Error ? error.message : "The mock request failed.",
      });
    }
  }

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return documented;
    return documented.filter((endpoint) =>
      `${endpoint.method} ${endpoint.name} ${endpoint.url}`.toLowerCase().includes(term)
    );
  }, [documented, query]);

  return {
    baseUrl,
    endpoints,
    documented,
    filtered,
    query,
    setQuery,
    pathFor,
    probe,
    runProbe,
    copyBaseUrl: () => copyToClipboard(baseUrl, "Mock base URL"),
  };
}
