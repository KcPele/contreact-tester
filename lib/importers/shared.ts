import type { HttpMethod } from "@/lib/endpoints/types";

export const HTTP_METHODS: readonly HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

export function asMethod(value: unknown): HttpMethod | null {
  const upper = String(value ?? "GET").toUpperCase();
  return (HTTP_METHODS as readonly string[]).includes(upper) ? (upper as HttpMethod) : null;
}

/** Credentials and transport headers never come along on import. */
const DROPPED_HEADERS = /^(authorization|cookie|set-cookie|x-api-key|api-key|x-auth-token|proxy-authorization|host|content-length|connection|accept-encoding|user-agent|origin|referer|sec-[\w-]+|:.*|pragma|cache-control|if-none-match|if-modified-since|priority|dnt|upgrade-insecure-requests)$/i;

export function keepHeader(name: string): boolean {
  return !DROPPED_HEADERS.test(name.trim());
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_ID = /^[0-9a-f]{24}$/i; // Mongo ObjectId

/**
 * Turns concrete ids into {id} placeholders so recorded traffic for
 * /users/41 and /users/42 collapses into one /users/{id} endpoint.
 */
export function templatePath(path: string): { path: string; params: Record<string, string> } {
  const params: Record<string, string> = {};
  const segments = path.split("/").map((segment, index, all) => {
    if (!segment) return segment;
    const postmanVar = segment.match(/^:([A-Za-z_][\w-]*)$/);
    if (postmanVar) {
      params[postmanVar[1]!] = "";
      return `{${postmanVar[1]}}`;
    }
    if (/^\{[^}]+\}$/.test(segment)) return segment;
    if (/^\d+$/.test(segment) || UUID.test(segment) || HEX_ID.test(segment)) {
      const previous = all[index - 1]?.replace(/s$/, "").replace(/[^A-Za-z0-9]/g, "") || "resource";
      let name = `${previous}Id`;
      while (name in params) name = `${name}_`;
      params[name] = segment;
      return `{${name}}`;
    }
    return segment;
  });
  return { path: segments.join("/") || "/", params };
}

export function mostCommon(values: Array<string | undefined>): string | undefined {
  const counts = new Map<string, number>();
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((left, right) => right[1] - left[1])[0]?.[0];
}

export function prettyJson(text: string | undefined): string {
  if (!text) return "";
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

export function isJsonContent(contentType: string | undefined): boolean {
  return /json/i.test(contentType ?? "");
}
