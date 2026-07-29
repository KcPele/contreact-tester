import type { MockEndpoint } from "./mock-handler";

export type RouteMatch = {
  endpoint: MockEndpoint;
  pathParams: Record<string, string>;
};

type CompiledRoute = {
  endpoint: MockEndpoint;
  segments: string[];
  /** Literal segment count; higher means more specific, so it wins ties. */
  specificity: number;
};

function splitPath(path: string): string[] {
  return path.split("/").filter((segment) => segment.length > 0);
}

function isTemplate(segment: string): boolean {
  return segment.startsWith("{") && segment.endsWith("}");
}

export function compileRoutes(
  endpoints: readonly MockEndpoint[]
): CompiledRoute[] {
  return endpoints
    .map((endpoint) => {
      const segments = splitPath(endpoint.path);
      return {
        endpoint,
        segments,
        specificity: segments.filter((segment) => !isTemplate(segment)).length,
      };
    })
    // Prefer the most literal route so `/users/me` beats `/users/{id}`.
    .sort((left, right) => right.specificity - left.specificity);
}

export function matchRoute(
  routes: readonly CompiledRoute[],
  method: string,
  pathname: string
): RouteMatch | undefined {
  const requested = splitPath(pathname);
  for (const route of routes) {
    if (route.endpoint.method !== method.toUpperCase()) continue;
    if (route.segments.length !== requested.length) continue;
    const pathParams: Record<string, string> = {};
    let matched = true;
    for (let index = 0; index < route.segments.length; index += 1) {
      const segment = route.segments[index];
      const actual = requested[index];
      if (isTemplate(segment)) {
        pathParams[segment.slice(1, -1)] = decodeURIComponent(actual);
        continue;
      }
      if (segment !== actual) {
        matched = false;
        break;
      }
    }
    if (matched) return { endpoint: route.endpoint, pathParams };
  }
  return undefined;
}

/** Methods a path supports, for an accurate 405 `Allow` header. */
export function allowedMethods(
  routes: readonly CompiledRoute[],
  pathname: string
): string[] {
  const requested = splitPath(pathname);
  const methods = new Set<string>();
  for (const route of routes) {
    if (route.segments.length !== requested.length) continue;
    const matched = route.segments.every(
      (segment, index) => isTemplate(segment) || segment === requested[index]
    );
    if (matched) methods.add(route.endpoint.method);
  }
  return [...methods].sort();
}
