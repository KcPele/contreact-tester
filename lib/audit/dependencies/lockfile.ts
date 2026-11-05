/**
 * Extracts exact package versions from JavaScript lockfiles without a YAML
 * dependency. Only name/version pairs are needed for a vulnerability lookup.
 */

export type LockedPackage = { name: string; version: string };
export type LockfileFormat = "package-lock" | "pnpm-lock" | "yarn-lock" | "package-json";
export type ParsedLockfile = { format: LockfileFormat; packages: LockedPackage[]; approximate: boolean };

const MAX_PACKAGES = 3_000;
const SEMVER = /\d+\.\d+\.\d+(?:-[\w.]+)?/;

function unique(packages: LockedPackage[]): LockedPackage[] {
  const seen = new Set<string>();
  return packages.filter((entry) => {
    const key = `${entry.name}@${entry.version}`;
    if (seen.has(key) || !SEMVER.test(entry.version)) return false;
    seen.add(key);
    return true;
  }).slice(0, MAX_PACKAGES);
}

function fromPackageLock(json: Record<string, unknown>): LockedPackage[] {
  const packages = json.packages as Record<string, { version?: string; link?: boolean }> | undefined;
  if (packages) {
    return Object.entries(packages)
      .filter(([path, entry]) => path.includes("node_modules/") && entry.version && !entry.link)
      .map(([path, entry]) => ({ name: path.slice(path.lastIndexOf("node_modules/") + 13), version: entry.version! }));
  }
  const found: LockedPackage[] = [];
  const walk = (dependencies: unknown, depth: number) => {
    if (!dependencies || typeof dependencies !== "object" || depth > 20) return;
    for (const [name, entry] of Object.entries(dependencies as Record<string, { version?: string; dependencies?: unknown }>)) {
      if (entry.version) found.push({ name, version: entry.version });
      walk(entry.dependencies, depth + 1);
    }
  };
  walk(json.dependencies, 0);
  return found;
}

function fromPackageJson(json: Record<string, unknown>): LockedPackage[] {
  const ranges = { ...(json.dependencies as Record<string, string>), ...(json.devDependencies as Record<string, string>) };
  return Object.entries(ranges)
    .map(([name, range]) => ({ name, version: String(range).match(SEMVER)?.[0] ?? "" }));
}

function fromPnpmLock(text: string): LockedPackage[] {
  const found: LockedPackage[] = [];
  // v6: "  /name@1.2.3:" / "  /@scope/name@1.2.3(peer@1):"  v9: "  name@1.2.3:" / "  '@scope/name@1.2.3':"
  const line = /^ {2}['"]?\/?((?:@[^@\s/'"]+\/)?[^@\s/'"]+)@(\d+\.\d+\.\d+[^:('"\s]*)/;
  for (const raw of text.split(/\r?\n/)) {
    const match = raw.match(line);
    if (match) found.push({ name: match[1]!, version: match[2]! });
  }
  return found;
}

function fromYarnLock(text: string): LockedPackage[] {
  const found: LockedPackage[] = [];
  let names: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    if (/^\S.*:$/.test(raw) && !raw.startsWith("#")) {
      names = raw.slice(0, -1).split(",").map((entry) => entry.trim().replace(/^"|"$/g, "")).map((spec) => spec.slice(0, spec.lastIndexOf("@")) || spec);
      continue;
    }
    const version = raw.match(/^ {2}version:? "?([^"\s]+)"?/)?.[1];
    if (version && names.length) {
      for (const name of new Set(names)) found.push({ name, version });
      names = [];
    }
  }
  return found;
}

export function parseLockfile(text: string): ParsedLockfile {
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) {
    let json: Record<string, unknown>;
    try {
      json = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      throw new Error("The file looks like JSON but could not be parsed.");
    }
    if ("lockfileVersion" in json) return { format: "package-lock", packages: unique(fromPackageLock(json)), approximate: false };
    if ("dependencies" in json || "devDependencies" in json) return { format: "package-json", packages: unique(fromPackageJson(json)), approximate: true };
    throw new Error("No dependencies found in this JSON file.");
  }
  if (/^lockfileVersion:/m.test(trimmed)) return { format: "pnpm-lock", packages: unique(fromPnpmLock(trimmed)), approximate: false };
  if (/^# yarn lockfile|^__metadata:|^"?[^\s]+@[^\s]+"?.*:$/m.test(trimmed)) return { format: "yarn-lock", packages: unique(fromYarnLock(trimmed)), approximate: false };
  throw new Error("Unrecognised file. Paste package-lock.json, pnpm-lock.yaml, yarn.lock or package.json.");
}
