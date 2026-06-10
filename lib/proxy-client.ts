import { useAuthStore } from "@/lib/stores/auth-store";
import type { HttpMethod } from "@/lib/stores/endpoints-store";
import { getPath } from "@/lib/utils";

export type ProxyResult =
  | { ok: boolean; status: number; data: unknown }
  | { ok: false; status: 0; error: string };

export function resolveUrl(url: string, baseUrl: string): string {
  if (/^https?:\/\//.test(url)) return url;
  if (!baseUrl) return url;
  return `${baseUrl.replace(/\/$/, "")}/${url.replace(/^\//, "")}`;
}

/**
 * Call a backend endpoint through /api/proxy (CORS-free). Attaches the
 * stored bearer token unless `auth: false`.
 */
export async function proxyFetch({
  url,
  method = "POST",
  body,
  auth = true,
}: {
  url: string;
  method?: HttpMethod;
  body?: unknown;
  auth?: boolean;
}): Promise<ProxyResult> {
  const { baseUrl, token } = useAuthStore.getState();
  const headers: Record<string, string> = {};
  if (auth && token) headers.authorization = `Bearer ${token}`;

  const response = await fetch("/api/proxy", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url: resolveUrl(url, baseUrl),
      method,
      headers,
      body:
        body === undefined
          ? undefined
          : typeof body === "string"
            ? body
            : JSON.stringify(body),
    }),
  });

  return (await response.json()) as ProxyResult;
}

/**
 * Backend responses are wrapped in {data, message, status} and sometimes
 * nested twice. Try the dot path at both depths.
 */
export function unwrap(data: unknown, path: string): unknown {
  const direct = getPath(data, path);
  if (direct !== undefined) return direct;
  return getPath(data, `data.${path}`);
}
