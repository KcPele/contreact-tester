import type { TestRequestRecord } from "./types";

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'"'"'`)}'`;
}

export function createCurlCommand(request: TestRequestRecord): string {
  const parts = ["curl", "--request", request.method.toUpperCase()];
  for (const [name, value] of Object.entries(request.headers).sort(
    ([left], [right]) => left.localeCompare(right)
  )) {
    parts.push("--header", shellQuote(`${name}: ${value}`));
  }
  if (request.body !== undefined && request.body !== "") {
    parts.push("--data-raw", shellQuote(request.body));
  }
  parts.push(shellQuote(request.url));
  return parts.join(" \\\n  ");
}
