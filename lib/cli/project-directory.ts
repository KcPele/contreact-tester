import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  canonicalStringify,
  digestTestingProjectContent,
  manifestContent,
} from "@/lib/testing/project-manifest/canonical";
import type {
  TestingProjectContent,
  TestingProjectManifest,
} from "@/lib/testing/project-manifest";

/**
 * The committed, reviewable form of a project.
 *
 * A single manifest file is one enormous JSON blob: a one-line assertion change
 * shows as a whole-file diff, and two people editing different endpoints
 * conflict. Exploding it into one file per entity makes pull request review and
 * merging work the way they do for code.
 *
 * `project.json` keeps only metadata and the digest, so the digest still covers
 * the recombined content and tampering is still detected.
 */

export const PROJECT_FILE = "project.json";

const COLLECTIONS = [
  { key: "endpoints", directory: "endpoints", optional: false },
  { key: "testCases", directory: "tests", optional: false },
  { key: "suites", directory: "suites", optional: false },
  { key: "workflows", directory: "workflows", optional: false },
  { key: "environments", directory: "environments", optional: false },
  { key: "dataTables", directory: "data-tables", optional: false },
  // Optional: a project exported before contract testing omits these entirely,
  // and reading one back must not invent empty arrays that change its shape.
  { key: "contracts", directory: "contracts", optional: true },
  { key: "contractTestCases", directory: "contract-tests", optional: true },
  { key: "contractSuites", directory: "contract-suites", optional: true },
] as const;

type CollectionKey = (typeof COLLECTIONS)[number]["key"];

type ProjectRoot = Omit<TestingProjectManifest, CollectionKey>;

/** Filesystem-safe, collision-free, and stable across writes. */
export function entityFileName(id: string): string {
  const normalized = id
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return `${normalized || "entity"}.json`;
}

/**
 * Canonical key order, but indented.
 *
 * `canonicalStringify` emits compact single-line JSON, which is right for
 * digesting and wrong for a committed file — a one-field change would still
 * show as a whole-line diff, defeating the point of splitting the project up.
 * Re-parsing preserves the canonical key order, so indenting stays
 * deterministic and byte-identical across exports.
 */
function stableJson(value: unknown): string {
  return `${JSON.stringify(JSON.parse(canonicalStringify(value)), null, 2)}\n`;
}

export async function writeProjectDirectory(
  manifest: TestingProjectManifest,
  directory: string
): Promise<string[]> {
  const written: string[] = [];
  const root: Record<string, unknown> = { ...manifest };
  for (const collection of COLLECTIONS) delete root[collection.key];

  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, PROJECT_FILE), stableJson(root), "utf8");
  written.push(PROJECT_FILE);

  for (const collection of COLLECTIONS) {
    const entities = (manifest[collection.key] ?? []) as ReadonlyArray<{ id: string }>;
    const target = join(directory, collection.directory);
    // Removing the directory first keeps a re-export from leaving behind files
    // for entities that were deleted in the app.
    await rm(target, { recursive: true, force: true });
    if (entities.length === 0) continue;
    await mkdir(target, { recursive: true });
    for (const entity of entities) {
      const fileName = entityFileName(entity.id);
      await writeFile(join(target, fileName), stableJson(entity), "utf8");
      written.push(join(collection.directory, fileName));
    }
  }
  return written;
}

async function readCollection(directory: string): Promise<unknown[]> {
  let names: string[];
  try {
    names = await readdir(directory);
  } catch {
    return [];
  }
  const files = names.filter((name) => name.endsWith(".json")).sort();
  const entities: unknown[] = [];
  for (const name of files) {
    entities.push(JSON.parse(await readFile(join(directory, name), "utf8")) as unknown);
  }
  return entities;
}

export type ReadProjectResult =
  | { ok: true; manifest: TestingProjectManifest }
  | { ok: false; message: string };

export async function readProjectDirectory(directory: string): Promise<ReadProjectResult> {
  let root: ProjectRoot;
  try {
    root = JSON.parse(await readFile(join(directory, PROJECT_FILE), "utf8")) as ProjectRoot;
  } catch {
    return { ok: false, message: `No ${PROJECT_FILE} found in ${directory}` };
  }

  const collections: Record<string, unknown[]> = {};
  for (const collection of COLLECTIONS) {
    const entities = await readCollection(join(directory, collection.directory));
    if (collection.optional && entities.length === 0) continue;
    collections[collection.key] = entities;
  }

  return { ok: true, manifest: { ...root, ...collections } as TestingProjectManifest };
}

/** Recomputes the digest so a hand-edited directory cannot silently drift. */
export async function recomputeDigest(
  manifest: TestingProjectManifest
): Promise<TestingProjectManifest> {
  const rest: Record<string, unknown> = { ...manifest };
  delete rest.contentDigest;
  const contentDigest = await digestTestingProjectContent(
    manifestContent(rest as unknown as Omit<TestingProjectManifest, "contentDigest">)
  );
  return { ...manifest, contentDigest };
}

export function isProjectContent(value: unknown): value is TestingProjectContent {
  return Boolean(value && typeof value === "object" && "backend" in value);
}
