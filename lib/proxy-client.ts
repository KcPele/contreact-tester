import { toast } from "sonner";
import { parseJsonPreserving } from "@/lib/json";
import { useAuthStore } from "@/lib/stores/auth-store";
import type { HttpMethod } from "@/lib/stores/endpoints-store";
import { getPath } from "@/lib/utils";
import { shapePaths } from "@/lib/contracts-api/traffic-recording";
import { useTrafficStore } from "@/lib/stores/traffic-store";

export type ProxyResult =
  | {
      ok: boolean;
      status: number;
      headers: Record<string, string>;
      data: unknown;
      bodyBytes: number;
    }
  | { ok: false; status: 0; error: string };

export function resolveUrl(url: string, baseUrl: string): string {
  if (/^https?:\/\//.test(url)) return url;
  if (!baseUrl) return url;
  return `${baseUrl.replace(/\/$/, "")}/${url.replace(/^\//, "")}`;
}

export function utf8BodyBytes(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

/**
 * Call a backend endpoint through /api/proxy (CORS-free). Resolves the base
 * URL and bearer token from the given backend profile (default profile when
 * omitted); attaches the token unless `auth: false`.
 */
export async function proxyFetch({
  url,
  method = "POST",
  body,
  auth = true,
  headers: extraHeaders,
  profileId,
  signal,
}: {
  url: string;
  method?: HttpMethod;
  body?: unknown;
  auth?: boolean;
  /** Extra headers forwarded upstream (authorization, x-*, accept). */
  headers?: Record<string, string>;
  /** Backend profile to resolve baseUrl/token from. */
  profileId?: string;
  /** Cancels the browser-to-proxy request. */
  signal?: AbortSignal;
}): Promise<ProxyResult> {
  const store = useAuthStore.getState();
  const resolvedProfileId =
    profileId && store.profiles[profileId] ? profileId : store.defaultProfileId;
  const { baseUrl, token } = store.profiles[resolvedProfileId];
  const headers: Record<string, string> = { ...extraHeaders };
  if (auth && token) headers.authorization = `Bearer ${token}`;

  const startedAt = performance.now();
  const response = await fetch("/api/proxy", {
    method: "POST",
    signal,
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

  const envelope = (await response.json()) as
    | {
        ok: boolean;
        status: number;
        headers?: Record<string, string>;
        bodyText: string;
      }
    | { ok: false; status: 0; error: string };

  if ("error" in envelope) return envelope;

  // Lossless parse: numbers above 2^53 become exact digit strings.
  let data: unknown = envelope.bodyText;
  try {
    data = parseJsonPreserving(envelope.bodyText);
  } catch {
    // keep raw text
  }

  if (auth && token && envelope.status === 401) {
    useAuthStore.getState().markExpired(resolvedProfileId);
    toast.error("Session expired — re-authenticate in the backend panel.", {
      id: "ct-token-expired",
    });
  }

  // Recording is off unless the backend has it switched on, and stores shape
  // only — never a value. See lib/stores/traffic-store.ts.
  recordExchange({
    profileId: resolvedProfileId,
    url,
    method,
    status: envelope.status,
    headers,
    body,
    data,
    durationMs: Math.round(performance.now() - startedAt),
  });

  return {
    ok: envelope.ok,
    status: envelope.status,
    headers: envelope.headers ?? {},
    data,
    bodyBytes: utf8BodyBytes(envelope.bodyText),
  };
}

/**
 * Derives the recordable shape of one exchange.
 *
 * Kept beside the fetch rather than inside the store so the store never sees a
 * real body: by the time anything is handed over it is already just paths.
 */
function recordExchange(input: {
  profileId: string;
  url: string;
  method: string;
  status: number;
  headers: Record<string, string>;
  body: unknown;
  data: unknown;
  durationMs: number;
}): void {
  const traffic = useTrafficStore.getState();
  if (!traffic.recording[input.profileId]) return;
  try {
    const parsed = new URL(input.url, "https://proxy.invalid");
    const requestBody =
      typeof input.body === "string"
        ? (JSON.parse(input.body) as unknown)
        : input.body;
    traffic.record(input.profileId, {
      method: input.method,
      path: parsed.pathname,
      status: input.status,
      parameters: [
        ...[...parsed.searchParams.keys()].map((name) => `query:${name}`),
        ...Object.keys(input.headers).map((name) => `header:${name.toLowerCase()}`),
      ],
      requestBodyPaths: shapePaths(requestBody),
      responseBodyPaths: shapePaths(input.data),
      durationMs: input.durationMs,
      observedAt: new Date().toISOString(),
    });
  } catch {
    // Recording is a convenience. A malformed URL or body must never fail the
    // request it was observing.
  }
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
