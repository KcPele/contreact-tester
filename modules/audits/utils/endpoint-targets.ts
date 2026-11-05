import type { ScanTarget } from "@/lib/audit/types";
import { buildEndpointContext, prepareEndpointExecution } from "@/lib/endpoints/execution";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { resolveUrl } from "@/lib/proxy-client";
import type { BackendProfile } from "@/lib/stores/auth-store";

/** Resolves a stored endpoint into an absolute scan target. */
export function endpointToTarget(endpoint: EndpointConfig, profile: BackendProfile, withAuth: boolean): ScanTarget | null {
  try {
    const prepared = prepareEndpointExecution(endpoint, buildEndpointContext(undefined, 1, profile.id, { includeToken: withAuth }));
    const headers: Record<string, string> = { ...prepared.headers };
    if (withAuth && profile.token) headers.authorization = `Bearer ${profile.token}`;
    if (!withAuth) delete headers.authorization;
    return {
      endpointId: endpoint.id,
      name: endpoint.name,
      method: endpoint.method,
      url: new URL(resolveUrl(prepared.url, profile.baseUrl)).toString(),
      headers,
    };
  } catch {
    return null;
  }
}
