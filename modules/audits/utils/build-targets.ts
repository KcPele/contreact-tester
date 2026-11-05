import type { ScanTarget } from "@/lib/audit/types";

const METHOD = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+/i;

/** Parses "GET https://api.example.com/users" lines (method optional). */
export function parseCustomTargets(text: string): { targets: ScanTarget[]; invalid: string[] } {
  const targets: ScanTarget[] = [];
  const invalid: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const method = line.match(METHOD)?.[1]?.toUpperCase() ?? "GET";
    const url = line.replace(METHOD, "").trim();
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("protocol");
      targets.push({ method, url: parsed.toString(), name: `${method} ${parsed.pathname}` });
    } catch {
      invalid.push(line);
    }
  }
  return { targets, invalid };
}
