import { asMethod, isJsonContent, keepHeader, mostCommon, prettyJson, templatePath } from "./shared";
import type { ImportedCollection, ImportedRequest } from "./types";

/** HAR 1.2 (browser DevTools "Save all as HAR") → API requests. */

type HarHeader = { name?: string; value?: string };
type HarEntry = {
  _resourceType?: string;
  request?: { method?: string; url?: string; headers?: HarHeader[]; postData?: { mimeType?: string; text?: string } };
  response?: { status?: number; content?: { mimeType?: string; text?: string; encoding?: string } };
};

const STATIC_ASSET = /\.(js|mjs|css|map|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf|eot|mp4|webm|mp3|wasm|html?)$/i;
const MAX_BODY = 50_000;

export function isHar(value: unknown): boolean {
  return Array.isArray((value as { log?: { entries?: unknown } } | null)?.log?.entries);
}

function isApiEntry(entry: HarEntry): boolean {
  const type = entry._resourceType?.toLowerCase();
  if (type && type !== "xhr" && type !== "fetch") return false;
  const url = entry.request?.url ?? "";
  if (!/^https?:/i.test(url)) return false;
  try {
    if (STATIC_ASSET.test(new URL(url).pathname)) return false;
  } catch {
    return false;
  }
  if (entry.request?.method?.toUpperCase() === "OPTIONS") return false;
  // Without a resource type, keep JSON-ish exchanges only.
  return Boolean(type) || isJsonContent(entry.response?.content?.mimeType) || isJsonContent(entry.request?.postData?.mimeType);
}

export function parseHar(json: unknown, options: { origin?: string } = {}): ImportedCollection {
  if (!isHar(json)) throw new Error("This is not a HAR file (missing log.entries).");
  const entries = (json as { log: { entries: HarEntry[] } }).log.entries;
  const byKey = new Map<string, ImportedRequest>();
  let skipped = 0;

  for (const entry of entries) {
    if (!isApiEntry(entry)) {
      skipped += 1;
      continue;
    }
    const method = asMethod(entry.request?.method);
    if (!method) continue;
    const url = new URL(entry.request!.url!);
    if (options.origin && url.origin !== options.origin) continue;
    const templated = templatePath(url.pathname);
    const key = `${method} ${url.origin}${templated.path}`;
    const status = entry.response?.status ?? 0;
    const responseText = entry.response?.content?.encoding === "base64" ? undefined : entry.response?.content?.text;
    const example = status > 0 ? { status, ...(responseText && responseText.length < MAX_BODY ? { body: responseText } : {}) } : null;

    const existing = byKey.get(key);
    if (existing) {
      if (example && !existing.examples.some((seen) => seen.status === example.status)) existing.examples.push(example);
      continue;
    }
    const contentType = entry.request?.postData?.mimeType?.split(";")[0];
    const headers = Object.fromEntries(
      (entry.request?.headers ?? [])
        .filter((header) => header.name && keepHeader(header.name))
        .map((header) => [header.name!.toLowerCase(), header.value ?? ""])
    );
    const segments = templated.path.split("/").filter(Boolean);
    byKey.set(key, {
      key,
      name: `${method} ${templated.path}`,
      folder: segments[0] ?? "",
      method,
      origin: url.origin,
      path: templated.path,
      pathParams: templated.params,
      queryParams: [...url.searchParams.entries()].map(([name, value]) => ({ name, value, required: false, enabled: true })),
      headers,
      body: method === "GET" || method === "HEAD" ? "" : isJsonContent(contentType) ? prettyJson(entry.request?.postData?.text) : entry.request?.postData?.text ?? "",
      ...(contentType ? { contentType } : {}),
      examples: example ? [example] : [],
      warnings: contentType && !isJsonContent(contentType) ? [`Request body is ${contentType}; this app sends JSON bodies.`] : [],
    });
  }

  const requests = [...byKey.values()];
  return {
    format: "har",
    title: "HAR recording",
    requests,
    suggestedBaseUrl: mostCommon(requests.map((request) => request.origin)),
    warnings: [
      ...(skipped ? [`Ignored ${skipped} page, script, style, image and preflight request(s).`] : []),
      "Cookies, Authorization and API-key headers from the recording were not imported.",
    ],
  };
}
