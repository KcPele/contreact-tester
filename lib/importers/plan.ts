import type { EndpointConfig } from "@/lib/endpoints/types";
import type { ApiAssertion } from "@/lib/testing/types";
import type { ImportedCollection, ImportedRequest } from "./types";

export type CollectionImportItem = {
  request: ImportedRequest;
  endpoint: Omit<EndpointConfig, "id">;
  /** An existing endpoint with the same method and route. */
  duplicateOf?: string;
};

function originOf(url: string): string | undefined {
  try {
    return new URL(url).origin.toLowerCase();
  } catch {
    return undefined;
  }
}

/** "/users/{id}" and "/users/{userId}" are the same route. */
function routeKey(method: string, url: string, baseUrl: string): string {
  let path = url;
  let origin = originOf(baseUrl) ?? "";
  if (/^https?:\/\//i.test(url)) {
    const parsed = new URL(url);
    origin = parsed.origin.toLowerCase();
    path = parsed.pathname;
  }
  const basePath = (() => {
    try {
      return new URL(baseUrl).pathname.replace(/\/$/, "");
    } catch {
      return "";
    }
  })();
  if (!/^https?:\/\//i.test(url) && basePath && !path.startsWith(basePath)) path = `${basePath}${path}`;
  return `${method} ${origin}${path.split("?")[0]!.replace(/\{[^}]*\}/g, "{}").replace(/\/$/, "")}`;
}

export function endpointUrl(request: ImportedRequest, baseUrl: string): string {
  const base = originOf(baseUrl);
  if (!request.origin || request.origin === base) {
    const basePath = base ? new URL(baseUrl).pathname.replace(/\/$/, "") : "";
    return basePath && request.path.startsWith(`${basePath}/`) ? request.path.slice(basePath.length) : request.path;
  }
  return `${request.origin}${request.path}`;
}

/** Turns parsed requests into endpoints for one backend, flagging duplicates. */
export function planCollectionImport(
  collection: ImportedCollection,
  options: { profileId: string; baseUrl: string; existing: readonly EndpointConfig[]; defaultProfileId?: string }
): CollectionImportItem[] {
  const existing = options.existing.filter((endpoint) => (endpoint.backendId ?? options.defaultProfileId) === options.profileId);
  const existingKeys = new Map(existing.map((endpoint) => [routeKey(endpoint.method, endpoint.url, options.baseUrl), endpoint.id]));
  return collection.requests.map((request) => {
    const url = endpointUrl(request, options.baseUrl);
    const endpoint: Omit<EndpointConfig, "id"> = {
      name: request.name,
      method: request.method,
      url,
      body: request.body,
      backendId: options.profileId,
      ...(Object.keys(request.pathParams).length ? { pathParams: request.pathParams } : {}),
      ...(request.queryParams.length ? { queryParams: request.queryParams } : {}),
      ...(Object.keys(request.headers).length ? { headers: request.headers } : {}),
      ...(request.contentType ? { requestContentType: request.contentType } : {}),
    };
    const duplicateOf = existingKeys.get(routeKey(request.method, url, options.baseUrl));
    return { request, endpoint, ...(duplicateOf ? { duplicateOf } : {}) };
  });
}

/** One status test per imported request, from the first successful response seen. */
export function statusTestFor(request: ImportedRequest): { name: string; assertions: ApiAssertion[] } | null {
  const success = request.examples.find((example) => example.status >= 200 && example.status < 300);
  if (!success) return null;
  return {
    name: `${request.name} returns ${success.status}`,
    assertions: [
      { id: crypto.randomUUID(), kind: "status-equals", label: `Returns ${success.status} (as recorded)`, enabled: true, expected: success.status },
    ],
  };
}
