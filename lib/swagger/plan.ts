import type { EndpointConfig } from "@/lib/endpoints/types";
import { stableHash, stableJson } from "./hash";
import type { ParsedOperation, ParsedSpec } from "./types";

export type ImportActionKind = "create" | "update" | "conflict";

export type ImportAction = {
  key: string;
  kind: ImportActionKind;
  operation: ParsedOperation;
  endpoint: Omit<EndpointConfig, "id">;
  existingId?: string;
  reason?: string;
};

export type ImportPlan = {
  source: ParsedSpec;
  profileId: string;
  serverUrl?: string;
  actions: ImportAction[];
};

type ImportOptions = {
  serverUrl?: string;
  selectedKeys?: Set<string>;
  profileBaseUrl?: string;
  defaultProfileId?: string;
};

function resolvedRouteKey(url: string, baseUrl?: string): string {
  const resolved = /^https?:\/\//i.test(url)
    ? url
    : baseUrl
      ? joinServer(baseUrl, url)
      : url;
  try {
    const absolute = /^https?:\/\//i.test(resolved);
    const parsed = new URL(resolved, "https://contract-tester.invalid");
    const path = parsed.pathname.replace(/\/$/, "") || "/";
    return absolute ? `${parsed.origin}${path}` : path;
  } catch {
    return resolved.split(/[?#]/, 1)[0].replace(/\/$/, "") || "/";
  }
}

function joinServer(server: string, path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  try {
    return new URL(path.replace(/^\//, ""), `${server.replace(/\/$/, "")}/`).toString();
  } catch {
    return `${server.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
  }
}

function joinPathPrefix(prefix: string, path: string): string {
  return `${prefix.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
}

function endpointBaseline(endpoint: Omit<EndpointConfig, "id"> | EndpointConfig) {
  return {
    name: endpoint.name,
    method: endpoint.method,
    url: endpoint.url,
    body: endpoint.body,
    backendId: endpoint.backendId,
    pathParams: endpoint.pathParams ?? {},
    queryParams: endpoint.queryParams ?? [],
    parameterDefinitions: endpoint.parameterDefinitions ?? [],
    headers: endpoint.headers ?? {},
    requestContentType: endpoint.requestContentType,
    requestBodyDefinition: endpoint.requestBodyDefinition,
    responseDefinitions: endpoint.responseDefinitions ?? [],
  };
}

export function endpointBaselineHash(
  endpoint: Omit<EndpointConfig, "id"> | EndpointConfig
): string {
  return stableHash(stableJson(endpointBaseline(endpoint)));
}

function operationUrl(
  operation: ParsedOperation,
  selectedServer?: string
): string {
  const operationServer =
    selectedServer && operation.serverUrls.includes(selectedServer)
      ? selectedServer
      : operation.serverUrls[0];
  if (!operationServer) return operation.path;
  if (operationServer === selectedServer) {
    return /^https?:\/\//i.test(operationServer)
      ? joinServer(operationServer, operation.path)
      : joinPathPrefix(operationServer, operation.path);
  }
  if (/^https?:\/\//i.test(operationServer)) {
    return joinServer(operationServer, operation.path);
  }
  if (selectedServer) {
    return joinServer(joinServer(selectedServer, operationServer), operation.path);
  }
  return operation.path;
}

function endpointFromOperation(
  source: ParsedSpec,
  profileId: string,
  operation: ParsedOperation,
  selectedServer?: string
): Omit<EndpointConfig, "id"> {
  const base = {
    name: operation.summary.slice(0, 120),
    method: operation.method,
    url: operationUrl(operation, selectedServer),
    body: operation.bodyTemplate,
    backendId: profileId,
    pathParams: operation.pathParams,
    queryParams: operation.queryParams,
    parameterDefinitions: operation.parameterDefinitions,
    headers: operation.headers,
    requestContentType: operation.requestContentType,
    requestBodyDefinition: operation.requestBodyDefinition,
    responseDefinitions: operation.responses,
  } satisfies Omit<EndpointConfig, "id" | "importMeta">;
  return {
    ...base,
    importMeta: {
      sourceId: source.sourceId,
      sourceTitle: source.title,
      sourceHash: source.sourceHash,
      operationKey: operation.key,
      baselineHash: endpointBaselineHash(base),
      importedAt: new Date(0).toISOString(),
    },
  };
}

export function planOpenApiImport(
  source: ParsedSpec,
  profileId: string,
  existingEndpoints: EndpointConfig[],
  options: ImportOptions = {}
): ImportPlan {
  const profileEndpoints = existingEndpoints.filter(
    (endpoint) =>
      (endpoint.backendId ?? options.defaultProfileId) === profileId
  );
  const operations = options.selectedKeys
    ? source.operations.filter((operation) => options.selectedKeys!.has(operation.key))
    : source.operations;

  const actions = operations.map((operation): ImportAction => {
    const endpoint = endpointFromOperation(
      source,
      profileId,
      operation,
      options.serverUrl
    );
    const imported = profileEndpoints.find(
      (candidate) =>
        candidate.importMeta?.sourceId === source.sourceId &&
        candidate.importMeta.operationKey === operation.key
    );
    if (imported) {
      const unchanged =
        endpointBaselineHash(imported) === imported.importMeta?.baselineHash;
      return {
        key: operation.key,
        kind: unchanged ? "update" : "conflict",
        operation,
        endpoint,
        existingId: imported.id,
        reason: unchanged
          ? undefined
          : "This imported endpoint was edited after its last import.",
      };
    }

    const routeMatch = profileEndpoints.find(
      (candidate) =>
        candidate.method === operation.method &&
        resolvedRouteKey(candidate.url, options.profileBaseUrl) ===
          resolvedRouteKey(endpoint.url, options.profileBaseUrl)
    );
    if (routeMatch) {
      return {
        key: operation.key,
        kind: "conflict",
        operation,
        endpoint,
        existingId: routeMatch.id,
        reason: "A manually created endpoint already uses this method and path.",
      };
    }
    return { key: operation.key, kind: "create", operation, endpoint };
  });

  return {
    source,
    profileId,
    serverUrl: options.serverUrl,
    actions,
  };
}

export function applyOpenApiImport(
  current: EndpointConfig[],
  plan: ImportPlan,
  selectedKeys: Set<string>,
  overwriteConflictKeys: Set<string>,
  idFactory: () => string = () => crypto.randomUUID()
) {
  const next = [...current];
  let created = 0;
  let updated = 0;
  let skipped = 0;
  const importedAt = new Date().toISOString();

  for (const action of plan.actions) {
    if (!selectedKeys.has(action.key)) continue;
    if (action.kind === "conflict" && !overwriteConflictKeys.has(action.key)) {
      skipped += 1;
      continue;
    }
    const endpoint = {
      ...action.endpoint,
      importMeta: action.endpoint.importMeta
        ? { ...action.endpoint.importMeta, importedAt }
        : undefined,
    };
    if (action.existingId) {
      const index = next.findIndex((candidate) => candidate.id === action.existingId);
      if (index === -1) {
        skipped += 1;
        continue;
      }
      next[index] = { ...endpoint, id: action.existingId };
      updated += 1;
    } else {
      next.push({ ...endpoint, id: idFactory() });
      created += 1;
    }
  }
  return { endpoints: next, created, updated, skipped };
}
