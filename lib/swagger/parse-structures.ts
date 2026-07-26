export type JsonObject = Record<string, unknown>;

export function record(value: unknown): JsonObject | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonObject
    : undefined;
}

export function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function materializeServer(
  raw: unknown,
  warnings: string[],
  label: string
): string | undefined {
  const server = record(raw);
  if (!server || typeof server.url !== "string") return undefined;
  const variables = record(server.variables) ?? {};
  return server.url.replace(/\{([^{}]+)\}/g, (_match, name: string) => {
    const variable = record(variables[name]);
    if (variable && variable.default !== undefined) return String(variable.default);
    warnings.push(`${label}: server variable “${name}” has no default.`);
    return `{${name}}`;
  });
}

export function serverUrls(raw: unknown, warnings: string[], label: string): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((server) => materializeServer(server, warnings, label))
    .filter((url): url is string => Boolean(url));
}

export function swaggerBaseUrls(root: JsonObject, warnings: string[]): string[] {
  if (typeof root.host !== "string") return [];
  const schemes = strings(root.schemes);
  if (schemes.length === 0) {
    schemes.push("https");
    warnings.push("Swagger 2.0 omitted schemes; HTTPS was assumed.");
  }
  const basePath = typeof root.basePath === "string" ? root.basePath : "";
  return schemes.map(
    (scheme) => `${scheme}://${root.host}${basePath}`.replace(/\/$/, "")
  );
}

export function chooseJsonMedia(content: unknown): [string, JsonObject] | undefined {
  const media = record(content);
  if (!media) return undefined;
  const entries = Object.entries(media).filter(([, value]) => record(value));
  const selected =
    entries.find(([type]) => type.toLowerCase() === "application/json") ??
    entries.find(([type]) => type.toLowerCase().includes("+json")) ??
    entries.find(([type]) => type.toLowerCase().includes("json"));
  return selected as [string, JsonObject] | undefined;
}
