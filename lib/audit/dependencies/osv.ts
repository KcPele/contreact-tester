import type { LockedPackage } from "./lockfile";

/** Minimal OSV.dev client (https://google.github.io/osv.dev/api/). */

export type OsvVulnerability = {
  id: string;
  summary?: string;
  details?: string;
  aliases?: string[];
  database_specific?: { severity?: string; cwe_ids?: string[] };
  affected?: Array<{ package?: { name?: string; ecosystem?: string }; ranges?: Array<{ events?: Array<{ introduced?: string; fixed?: string }> }> }>;
  references?: Array<{ type?: string; url?: string }>;
};

export type OsvClient = {
  queryBatch: (packages: readonly LockedPackage[]) => Promise<string[][]>;
  vulnerability: (id: string) => Promise<OsvVulnerability | null>;
};

const BASE = "https://api.osv.dev/v1";
const BATCH = 500;

export function createOsvClient(fetcher: typeof fetch = fetch): OsvClient {
  return {
    async queryBatch(packages) {
      const results: string[][] = [];
      for (let start = 0; start < packages.length; start += BATCH) {
        const chunk = packages.slice(start, start + BATCH);
        const response = await fetcher(`${BASE}/querybatch`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ queries: chunk.map((entry) => ({ package: { name: entry.name, ecosystem: "npm" }, version: entry.version })) }),
          signal: AbortSignal.timeout(20_000),
        });
        if (!response.ok) throw new Error(`OSV returned ${response.status}`);
        const body = (await response.json()) as { results?: Array<{ vulns?: Array<{ id: string }> }> };
        for (let index = 0; index < chunk.length; index += 1) {
          results.push((body.results?.[index]?.vulns ?? []).map((vuln) => vuln.id));
        }
      }
      return results;
    },
    async vulnerability(id) {
      const response = await fetcher(`${BASE}/vulns/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) return null;
      return (await response.json()) as OsvVulnerability;
    },
  };
}
