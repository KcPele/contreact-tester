import { substitute, type PlaceholderContext } from "@/lib/placeholders";
import {
  methodAllowsBody,
  type EndpointConfig,
  type EndpointQueryParam,
} from "./types";

function resolvedText(value: string, context: PlaceholderContext): string {
  return String(substitute(value, context));
}

function replacePathParams(
  url: string,
  params: Record<string, string>,
  context: PlaceholderContext
): string {
  return url.replace(/\{([^{}]+)\}/g, (_match, name: string) => {
    const raw = params[name];
    if (raw === undefined || raw === "") {
      throw new Error(`Enter a value for path parameter “${name}”.`);
    }
    return encodeURIComponent(resolvedText(raw, context));
  });
}

function appendQueryParams(
  url: string,
  params: EndpointQueryParam[],
  context: PlaceholderContext
): string {
  const hashIndex = url.indexOf("#");
  const hash = hashIndex >= 0 ? url.slice(hashIndex) : "";
  const withoutHash = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const queryIndex = withoutHash.indexOf("?");
  const path = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash;
  const search = new URLSearchParams(
    queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : ""
  );
  const scalar = (value: unknown) =>
    typeof value === "string" ? value : (JSON.stringify(value) ?? "");

  for (const param of params) {
    if (!param.enabled) continue;
    if (param.required && param.value === "") {
      throw new Error(`Enter a value for query parameter “${param.name}”.`);
    }
    const resolved = resolvedText(param.value, context);
    let structured: unknown = resolved;
    try {
      structured = JSON.parse(resolved);
    } catch {
      // Plain query values are not JSON and stay as strings.
    }
    const style = param.style ?? "form";
    const explode = param.explode ?? style === "form";
    search.delete(param.name);
    for (const key of [...search.keys()]) {
      if (key.startsWith(`${param.name}[`)) search.delete(key);
    }
    if (Array.isArray(structured)) {
      if (style === "form" && explode) {
        for (const item of structured) search.append(param.name, scalar(item));
      } else {
        const delimiter =
          style === "spaceDelimited" ? " " : style === "pipeDelimited" ? "|" : ",";
        search.set(param.name, structured.map(scalar).join(delimiter));
      }
    } else if (structured && typeof structured === "object") {
      const entries = Object.entries(structured as Record<string, unknown>);
      if (style === "deepObject") {
        for (const [name, value] of entries) {
          search.set(`${param.name}[${name}]`, scalar(value));
        }
      } else if (style === "form" && explode) {
        for (const [name, value] of entries) search.set(name, scalar(value));
      } else {
        search.set(
          param.name,
          entries.flatMap(([name, value]) => [name, scalar(value)]).join(",")
        );
      }
    } else {
      search.set(param.name, scalar(structured));
    }
  }

  const encoded = search.toString();
  return `${path}${encoded ? `?${encoded}` : ""}${hash}`;
}

export function materializeEndpointRequest(
  endpoint: EndpointConfig,
  context: PlaceholderContext
) {
  const withPath = replacePathParams(
    endpoint.url,
    endpoint.pathParams ?? {},
    context
  );
  const url = appendQueryParams(withPath, endpoint.queryParams ?? [], context);
  const headers = Object.fromEntries(
    Object.entries(endpoint.headers ?? {})
      .filter(([, value]) => value !== "")
      .map(([name, value]) => [name, resolvedText(value, context)])
  );
  if (endpoint.requestContentType) {
    headers["content-type"] = endpoint.requestContentType;
  }
  return {
    url,
    headers,
    bodyAllowed: methodAllowsBody(endpoint.method),
  };
}
