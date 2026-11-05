import type { EndpointQueryParam } from "@/lib/endpoints/types";
import { asMethod, keepHeader, mostCommon, prettyJson, templatePath } from "./shared";
import type { ImportedCollection, ImportedRequest } from "./types";

/** Postman Collection v2.0 / v2.1 → requests. Scripts are not executed or imported. */

type KeyValue = { key?: string; value?: unknown; disabled?: boolean; type?: string };
type PostmanUrl = string | { raw?: string; host?: string[] | string; path?: string[] | string; query?: KeyValue[]; variable?: KeyValue[]; protocol?: string };
type PostmanBody = { mode?: string; raw?: string; urlencoded?: KeyValue[]; formdata?: KeyValue[]; graphql?: { query?: string; variables?: string }; options?: { raw?: { language?: string } } };
type PostmanRequest = { method?: string; url?: PostmanUrl; header?: KeyValue[] | string; body?: PostmanBody; auth?: { type?: string } };
type PostmanItem = { name?: string; item?: PostmanItem[]; request?: PostmanRequest | string; response?: Array<{ code?: number; body?: string }> };

const MAX_REQUESTS = 1_000;

function substitute(text: string, variables: Map<string, string>): string {
  return text.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (match, name: string) => variables.get(name) ?? match);
}

function rawUrl(url: PostmanUrl | undefined): string {
  if (!url) return "";
  if (typeof url === "string") return url;
  if (url.raw) return url.raw;
  const host = Array.isArray(url.host) ? url.host.join(".") : url.host ?? "";
  const path = Array.isArray(url.path) ? url.path.join("/") : url.path ?? "";
  return `${url.protocol ? `${url.protocol}://` : ""}${host}/${path}`;
}

/** Splits a (possibly still templated) URL into origin, path and query. */
function splitUrl(raw: string): { origin?: string; path: string; query: EndpointQueryParam[]; unresolved?: string } {
  const [beforeQuery, queryString = ""] = raw.split("?", 2) as [string, string?];
  const query = queryString
    .split("&")
    .filter(Boolean)
    .map((pair) => {
      const [name, value = ""] = pair.split("=");
      return { name: decodeURIComponent(name!), value: decodeURIComponent(value), required: false, enabled: true };
    });
  const absolute = beforeQuery.match(/^(https?:\/\/[^/]+)(\/.*)?$/i);
  if (absolute) return { origin: absolute[1]!.toLowerCase(), path: absolute[2] ?? "/", query };
  const templated = beforeQuery.match(/^\{\{\s*([\w.-]+)\s*\}\}(\/.*)?$/);
  if (templated) return { path: templated[2] ?? "/", query, unresolved: templated[1] };
  return { path: beforeQuery.startsWith("/") ? beforeQuery : `/${beforeQuery.replace(/^[^/]*\/?/, "")}`, query };
}

function bodyOf(body: PostmanBody | undefined): { body: string; contentType?: string; warning?: string } {
  if (!body?.mode) return { body: "" };
  const pairs = (list: KeyValue[] | undefined) =>
    JSON.stringify(Object.fromEntries((list ?? []).filter((entry) => !entry.disabled && entry.key && entry.type !== "file").map((entry) => [entry.key!, entry.value ?? ""])), null, 2);
  switch (body.mode) {
    case "raw":
      return { body: prettyJson(body.raw), ...(body.options?.raw?.language === "json" || /^\s*[[{]/.test(body.raw ?? "") ? { contentType: "application/json" } : {}) };
    case "urlencoded":
      return { body: pairs(body.urlencoded), contentType: "application/json", warning: "Form-encoded body converted to JSON — check the server accepts it." };
    case "formdata":
      return { body: pairs(body.formdata), contentType: "application/json", warning: "Multipart form converted to JSON; file fields were dropped." };
    case "graphql": {
      let variables: unknown = {};
      try { variables = JSON.parse(body.graphql?.variables || "{}"); } catch { variables = {}; }
      return { body: JSON.stringify({ query: body.graphql?.query ?? "", variables }, null, 2), contentType: "application/json" };
    }
    default:
      return { body: "", warning: `Body mode "${body.mode}" is not supported and was skipped.` };
  }
}

export function isPostmanCollection(value: unknown): boolean {
  const info = (value as { info?: { schema?: unknown; _postman_id?: unknown } } | null)?.info;
  return Boolean(info && (String(info.schema ?? "").includes("getpostman.com") || info._postman_id) && Array.isArray((value as { item?: unknown }).item));
}

export function parsePostmanCollection(json: unknown): ImportedCollection {
  if (!isPostmanCollection(json)) throw new Error("This is not a Postman v2 collection (missing info.schema or item).");
  const collection = json as { info: { name?: string }; item: PostmanItem[]; variable?: KeyValue[]; auth?: { type?: string } };
  const variables = new Map((collection.variable ?? []).filter((entry) => entry.key).map((entry) => [entry.key!, String(entry.value ?? "")]));
  const requests: ImportedRequest[] = [];
  const warnings: string[] = [];
  const seen = new Map<string, number>();
  let skippedAuth = Boolean(collection.auth?.type && collection.auth.type !== "noauth");

  const visit = (items: PostmanItem[], folder: string, depth: number) => {
    for (const item of items) {
      if (requests.length >= MAX_REQUESTS || depth > 10) return;
      if (item.item) {
        visit(item.item, folder ? `${folder} / ${item.name ?? ""}` : item.name ?? "", depth + 1);
        continue;
      }
      const request: PostmanRequest = typeof item.request === "string" ? { url: item.request } : item.request ?? {};
      const method = asMethod(request.method);
      if (!method) {
        warnings.push(`Skipped "${item.name}": unsupported method ${request.method}.`);
        continue;
      }
      if (request.auth?.type && request.auth.type !== "noauth" && request.auth.type !== "inherit") skippedAuth = true;
      const url = splitUrl(substitute(rawUrl(request.url), variables));
      const templated = templatePath(url.path);
      const pathVariables = typeof request.url === "object" ? request.url.variable ?? [] : [];
      for (const variable of pathVariables) if (variable.key && variable.key in templated.params) templated.params[variable.key] = String(variable.value ?? "");
      const headers = Object.fromEntries(
        (Array.isArray(request.header) ? request.header : [])
          .filter((header) => header.key && !header.disabled && keepHeader(header.key))
          .map((header) => [header.key!.toLowerCase(), String(header.value ?? "")])
      );
      const body = bodyOf(request.body);
      const itemWarnings = [
        ...(url.unresolved ? [`{{${url.unresolved}}} is not defined in the collection; the path was kept relative.`] : []),
        ...(body.warning ? [body.warning] : []),
      ];
      const baseKey = `${method} ${templated.path}`;
      const count = (seen.get(baseKey) ?? 0) + 1;
      seen.set(baseKey, count);
      requests.push({
        key: count === 1 ? baseKey : `${baseKey} #${count}`,
        name: item.name?.trim() || baseKey,
        folder,
        method,
        ...(url.origin ? { origin: url.origin } : {}),
        path: templated.path,
        pathParams: templated.params,
        queryParams: url.query,
        headers: body.contentType ? { ...headers, "content-type": body.contentType } : headers,
        body: method === "GET" || method === "HEAD" ? "" : body.body,
        ...(body.contentType ? { contentType: body.contentType } : {}),
        examples: (item.response ?? [])
          .filter((response) => typeof response.code === "number")
          .map((response) => ({ status: response.code!, ...(response.body ? { body: response.body } : {}) })),
        warnings: itemWarnings,
      });
    }
  };
  visit(collection.item, "", 0);
  if (requests.length >= MAX_REQUESTS) warnings.push(`Only the first ${MAX_REQUESTS} requests were imported.`);
  if (skippedAuth) warnings.push("Postman auth settings were not imported — configure authentication on the backend profile instead.");
  if (requests.some((request) => /\{\{[\w.-]+\}\}/.test(JSON.stringify(request.headers) + request.body))) {
    warnings.push("Some headers or bodies use {{variables}}; values not defined in this app stay as literal text.");
  }
  return {
    format: "postman",
    title: collection.info.name ?? "Postman collection",
    requests,
    suggestedBaseUrl: mostCommon(requests.map((request) => request.origin)),
    warnings,
  };
}
