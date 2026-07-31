import type { TestingProjectContent, TestingProjectManifest } from "./types";
import { UNSAFE_JSON_KEYS } from "./internal";

function canonicalValue(value: unknown, ancestors: WeakSet<object>): string {
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("Canonical JSON requires finite numbers");
    return JSON.stringify(value);
  }
  if (typeof value !== "object") throw new TypeError("Canonical JSON contains an unsupported value");
  if (ancestors.has(value)) throw new TypeError("Canonical JSON contains a cycle");
  ancestors.add(value);
  let serialized: string;
  if (Array.isArray(value)) {
    serialized = `[${value.map((item) => canonicalValue(item, ancestors)).join(",")}]`;
  } else {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError("Canonical JSON requires plain objects");
    }
    const entries = Object.keys(value as object).sort().map((key) => {
      if (UNSAFE_JSON_KEYS.has(key)) throw new TypeError("Canonical JSON contains an unsafe key");
      const child = (value as Record<string, unknown>)[key];
      return `${JSON.stringify(key)}:${canonicalValue(child, ancestors)}`;
    });
    serialized = `{${entries.join(",")}}`;
  }
  ancestors.delete(value);
  return serialized;
}

export function canonicalStringify(value: unknown): string {
  return canonicalValue(value, new WeakSet());
}

export function manifestContent(manifest: Omit<TestingProjectManifest, "contentDigest">): TestingProjectContent & { schemaVersion: 1 } {
  return {
    schemaVersion: manifest.schemaVersion,
    backend: manifest.backend,
    endpoints: manifest.endpoints,
    testCases: manifest.testCases,
    suites: manifest.suites,
    workflows: manifest.workflows,
    environments: manifest.environments,
    dataTables: manifest.dataTables,
    // Optional collections are only digested when present, so a manifest
    // written before contract testing keeps its original digest.
    ...(manifest.contracts ? { contracts: manifest.contracts } : {}),
    ...(manifest.contractTestCases ? { contractTestCases: manifest.contractTestCases } : {}),
    ...(manifest.contractSuites ? { contractSuites: manifest.contractSuites } : {}),
    ...(manifest.quarantine ? { quarantine: manifest.quarantine } : {}),
  };
}

export async function digestTestingProjectContent(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalStringify(value));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return `sha256:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

export function serializeTestingProjectManifest(manifest: TestingProjectManifest): string {
  return canonicalStringify(manifest);
}
