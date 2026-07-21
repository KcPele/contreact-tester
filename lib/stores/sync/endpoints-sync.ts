import {
  useEndpointsStore,
  type EndpointConfig,
} from "@/lib/stores/endpoints-store";
import { isLoggedIn } from "./is-logged-in";
import { isApplyingRemote } from "./remote-apply";
import { syncHeaders } from "./client-id";

let initialized = false;
let syncing = false;
let pendingSnapshot: EndpointConfig[] | null = null;

const extraFields = (endpoint: EndpointConfig) => ({
  pathParams: endpoint.pathParams ?? {},
  queryParams: endpoint.queryParams ?? [],
  headers: endpoint.headers ?? {},
  requestContentType: endpoint.requestContentType,
  responseDefinitions: endpoint.responseDefinitions ?? [],
  importMeta: endpoint.importMeta,
});

export async function hydrateEndpoints() {
  if (!isLoggedIn()) return;
  try {
    const res = await fetch("/api/endpoints");
    if (!res.ok) return;
    const data = await res.json();
    if (data.ok && Array.isArray(data.data)) {
      useEndpointsStore.setState({ endpoints: data.data as EndpointConfig[] });
    }
  } catch {
    // ignore — keep local state
  }
}

export function initEndpointsSync() {
  if (initialized) return;
  initialized = true;

  let lastSnapshot = JSON.stringify(useEndpointsStore.getState().endpoints);

  useEndpointsStore.subscribe((state) => {
    if (!isLoggedIn()) return;
    const snapshot = JSON.stringify(state.endpoints);
    if (snapshot === lastSnapshot) return;
    lastSnapshot = snapshot;
    // Changes applied from an incoming SSE event are already on the server.
    if (isApplyingRemote()) return;
    queueEndpointsSync(state.endpoints);
  });
}

function queueEndpointsSync(endpoints: EndpointConfig[]) {
  pendingSnapshot = endpoints;
  if (!syncing) void drainEndpointSync();
}

async function drainEndpointSync() {
  syncing = true;
  try {
    while (pendingSnapshot) {
      const snapshot = pendingSnapshot;
      pendingSnapshot = null;
      await syncEndpointsToServer(snapshot);
    }
  } finally {
    syncing = false;
  }
}

/**
 * Mirror local state to the server: upsert new/changed rows (client id
 * preserved so body bindings stay valid), delete rows removed locally.
 */
async function syncEndpointsToServer(endpoints: EndpointConfig[]) {
  try {
    const res = await fetch("/api/endpoints");
    if (!res.ok) return;
    const data = await res.json();
    if (!data.ok) return;

    const serverById = new Map(
      (data.data as EndpointConfig[]).map((e) => [e.id, e])
    );
    const localIds = new Set(endpoints.map((e) => e.id));

    for (const endpoint of endpoints) {
      const server = serverById.get(endpoint.id);
      const changed =
        !server ||
        server.name !== endpoint.name ||
        server.method !== endpoint.method ||
        server.url !== endpoint.url ||
        (server.body ?? "") !== endpoint.body ||
        (server.backendId ?? null) !== (endpoint.backendId ?? null) ||
        JSON.stringify(extraFields(server)) !== JSON.stringify(extraFields(endpoint));
      if (changed) {
        await fetch("/api/endpoints", {
          method: "POST",
          headers: syncHeaders(),
          body: JSON.stringify({
            id: endpoint.id,
            name: endpoint.name,
            method: endpoint.method,
            url: endpoint.url,
            body: endpoint.body,
            backendId: endpoint.backendId ?? null,
            ...extraFields(endpoint),
          }),
        });
      }
    }

    for (const id of serverById.keys()) {
      if (!localIds.has(id)) {
        await fetch(`/api/endpoints/${id}`, {
          method: "DELETE",
          headers: syncHeaders(),
        });
      }
    }
  } catch {
    // fire-and-forget
  }
}
