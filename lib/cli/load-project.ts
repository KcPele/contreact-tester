import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import {
  validateTestingProjectManifest,
  type TestingProjectManifest,
} from "@/lib/testing/project-manifest";
import { readProjectDirectory, recomputeDigest } from "./project-directory";

export type LoadProjectResult =
  | { ok: true; manifest: TestingProjectManifest; fromDirectory: boolean }
  | { ok: false; messages: string[] };

/**
 * Accepts either form of a project — a single manifest file or a committed
 * directory — so `run`, `mock`, and CI all take the same argument.
 *
 * Both paths go through the same validator. A directory's digest is recomputed
 * from its files first, since the committed digest covers content that now
 * lives across many files; validation then still rejects unsupported or unsafe
 * evidence exactly as it does for a single file.
 */
export async function loadProject(path: string): Promise<LoadProjectResult> {
  const absolute = resolve(path);

  let isDirectory = false;
  try {
    isDirectory = (await stat(absolute)).isDirectory();
  } catch {
    return { ok: false, messages: [`Cannot read project at ${path}`] };
  }

  if (isDirectory) {
    const read = await readProjectDirectory(absolute);
    if (!read.ok) return { ok: false, messages: [read.message] };
    const manifest = await recomputeDigest(read.manifest);
    const validation = await validateTestingProjectManifest(manifest);
    if (!validation.ok) {
      return {
        ok: false,
        messages: [
          "Project directory failed validation:",
          ...validation.errors.map((error) => `  ${error.path}: ${error.message}`),
        ],
      };
    }
    return { ok: true, manifest: validation.manifest, fromDirectory: true };
  }

  let raw: string;
  try {
    raw = await readFile(absolute, "utf8");
  } catch {
    return { ok: false, messages: [`Cannot read manifest at ${path}`] };
  }

  const validation = await validateTestingProjectManifest(raw);
  if (!validation.ok) {
    return {
      ok: false,
      messages: [
        "Manifest failed validation:",
        ...validation.errors.map((error) => `  ${error.path}: ${error.message}`),
      ],
    };
  }
  return { ok: true, manifest: validation.manifest, fromDirectory: false };
}
