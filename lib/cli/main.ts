import { mkdir, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { startMockServer } from "@/lib/mock/server";
import { githubAnnotations, githubSummary, isGithubActions } from "./annotations";
import { loadProject } from "./load-project";
import { runPackCommand } from "./pack-command";
import { applyShard, selectAffected } from "./selection";
import { parseArgs } from "./args";
import { exitCodeFor, formatCliReport, reporterFiles } from "./reporters";
import { resolveRuntimeConfig, type CliEnvironment } from "./runtime-config";
import { runProject, selectCases } from "./run-project";

export type CliIo = {
  stdout: (line: string) => void;
  stderr: (line: string) => void;
  environment: CliEnvironment;
  fetchImplementation?: typeof fetch;
  /** Resolves when the mock server should shut down. Tests supply their own. */
  waitForShutdown?: () => Promise<void>;
};

const EXIT_OK = 0;
const EXIT_FAILURES = 1;
const EXIT_UNUSABLE = 2;

/** Keeps the mock server alive until the process is interrupted. */
function waitForSignal(): Promise<void> {
  return new Promise((resolve) => {
    process.once("SIGINT", () => resolve());
    process.once("SIGTERM", () => resolve());
  });
}

/**
 * Runs the CLI and returns a process exit code rather than calling
 * `process.exit`, so the whole flow is testable end to end.
 */
export async function runCli(argv: readonly string[], io: CliIo): Promise<number> {
  const args = parseArgs(argv);
  if (!args.ok) {
    io.stderr(args.message);
    return EXIT_UNUSABLE;
  }
  const { options } = args;

  if (options.command === "unpack" || options.command === "pack") {
    return runPackCommand(options, io);
  }

  const loaded = await loadProject(options.manifestPath);
  if (!loaded.ok) {
    for (const message of loaded.messages) io.stderr(message);
    return EXIT_UNUSABLE;
  }
  const content = loaded.manifest;

  if (options.command === "mock") {
    const server = await startMockServer(content, { port: options.port });
    io.stdout(`Mock server for "${content.backend.name}" listening on ${server.url}`);
    io.stdout(`  ${content.endpoints.length} documented endpoints`);
    await (io.waitForShutdown ?? waitForSignal)();
    await server.close();
    return EXIT_OK;
  }

  const runtime = resolveRuntimeConfig(
    {
      baseUrlReference: content.backend.baseUrlReference,
      secretAliases: content.environments.flatMap((environment) =>
        options.environment === undefined || environment.name === options.environment
          ? environment.secretReferences.map((reference) => reference.name)
          : []
      ),
    },
    io.environment
  );
  if (runtime.errors.length > 0) {
    io.stderr("Missing runtime configuration:");
    for (const error of runtime.errors) {
      io.stderr(`  ${error.variable} ${error.reason}`);
    }
    return EXIT_UNUSABLE;
  }

  const selection = selectCases(content, {
    suiteId: options.suiteId,
    stopOnFailure: options.stopOnFailure,
  });
  if (!selection.ok) {
    io.stderr(selection.message);
    return EXIT_UNUSABLE;
  }
  let cases = selection.cases;
  if (options.changedPaths) {
    const affected = selectAffected(content, cases, options.changedPaths);
    cases = affected.cases;
    io.stdout(affected.narrowed
      ? `  narrowed to ${cases.length} affected case(s) by changed files`
      : "  changed files could not be mapped safely; running the full selection");
  }
  if (options.shard) {
    cases = applyShard(cases, options.shard);
    io.stdout(`  shard ${options.shard.index}/${options.shard.total}: ${cases.length} case(s)`);
  }
  if (cases.length === 0) {
    io.stderr("No enabled test cases matched the selection.");
    return EXIT_UNUSABLE;
  }

  const secretValues = Object.values(runtime.secrets);
  const run = await runProject({
    content,
    cases,
    baseUrl: runtime.baseUrl,
    secretValues,
    name: selection.suiteName ?? `${content.backend.name} — headless run`,
    suiteId: options.suiteId,
    stopOnFailure: selection.stopOnFailure,
    timeoutMs: options.timeoutMs,
    fetchImplementation: io.fetchImplementation,
  });

  if (options.reporters.includes("cli")) io.stdout(formatCliReport(run));

  // GitHub resolves SARIF and annotation paths against the repository root, so
  // an absolute path inside the workspace must be made relative to be clickable.
  const reportedPath = isAbsolute(options.manifestPath)
    ? relative(process.cwd(), options.manifestPath) || options.manifestPath
    : options.manifestPath;

  if (isGithubActions(io.environment)) {
    for (const annotation of githubAnnotations(run, reportedPath)) {
      io.stdout(annotation);
    }
    io.stdout(`::notice title=contract-tester::${githubSummary(run)}`);
  }

  const files = reporterFiles(run, options.reporters, reportedPath);
  if (files.length > 0) {
    const directory = resolve(options.outputDir);
    await mkdir(directory, { recursive: true });
    for (const file of files) {
      await writeFile(resolve(directory, file.fileName), file.content, "utf8");
      io.stdout(`  report written: ${resolve(directory, file.fileName)}`);
    }
  }

  return exitCodeFor(run) === 0 ? EXIT_OK : EXIT_FAILURES;
}
