import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { serializeTestingProjectManifest } from "@/lib/testing/project-manifest";
import type { CliOptions } from "./args";
import { loadProject } from "./load-project";
import { writeProjectDirectory } from "./project-directory";

export type PackIo = {
  stdout: (line: string) => void;
  stderr: (line: string) => void;
};

/**
 * Converts between the two project forms.
 *
 * `unpack` explodes a manifest into a reviewable directory; `pack` recombines
 * one for tools that expect a single file. Both round-trip through the same
 * validator, so neither can produce something the runner would reject.
 */
export async function runPackCommand(
  options: CliOptions,
  io: PackIo
): Promise<number> {
  const destination = options.outputPath;
  if (!destination) {
    io.stderr(`${options.command} requires a destination.`);
    return 2;
  }

  const loaded = await loadProject(options.manifestPath);
  if (!loaded.ok) {
    for (const message of loaded.messages) io.stderr(message);
    return 2;
  }

  if (options.command === "unpack") {
    const written = await writeProjectDirectory(loaded.manifest, resolve(destination));
    io.stdout(`Unpacked ${written.length} files into ${destination}`);
    return 0;
  }

  const target = resolve(destination);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, serializeTestingProjectManifest(loaded.manifest), "utf8");
  io.stdout(`Packed project into ${destination}`);
  return 0;
}
