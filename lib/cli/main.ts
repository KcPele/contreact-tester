import { mkdir, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { startMockServer } from "@/lib/mock/server";
import { createMockStore, SCENARIO_PRESETS } from "@/lib/mock/virtualisation";
import type { ApiTestRun } from "@/lib/testing/types";
import {
  buildNotificationText,
  postNotification,
  shouldNotify,
} from "@/lib/testing/notifications";
import { githubAnnotations, githubSummary, isGithubActions } from "./annotations";
import { loadProject } from "./load-project";
import { runPackCommand } from "./pack-command";
import { runAgent } from "./agent-command";
import { applyShard, selectAffected } from "./selection";
import { parseArgs, type CliOptions } from "./args";
import { exitCodeFor, formatCliReport, quarantineNote, reporterFiles } from "./reporters";
import type { TestingProjectContent } from "@/lib/testing/project-manifest";
import {
  analysisGateFailed,
  analyzeRun,
  formatRunAnalysis,
  shrinkRunFailures,
} from "./run-analysis";
import { lintProject } from "./lint-command";
import { diffProjects } from "./diff-command";
import { loadConsumerContracts } from "./load-consumers";
import type { ConsumerContract } from "@/lib/contracts-api/consumer-contract";
import { createShrinkExecutor } from "./shrink-executor";
import type { ShrinkResult } from "@/lib/testing/shrink";
import {
  resolveRuntimeConfig,
  TLS_CA_ALIAS,
  TLS_CERT_ALIAS,
  TLS_KEY_ALIAS,
  type CliEnvironment,
} from "./runtime-config";
import { resolveMutualTls } from "@/lib/testing/credential-vault";
import { planContractRuns, runContractPlans } from "./run-contracts";
import { createProjectExecutor, runProject, selectCases } from "./run-project";
import { runPerformanceProfile } from "@/lib/testing/performance/executor";
import { PROFILE_PRESETS } from "@/lib/testing/performance/profile";
import { formatPerformanceReport } from "@/lib/testing/performance/report";
import { runWorkflows, selectWorkflows } from "./run-workflows";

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

  // The agent gets its work from the control plane, so there is no project to
  // load and no base URL to resolve before starting.
  if (options.command === "agent") {
    return runAgent(
      {
        serverUrl: options.serverUrl!,
        token: options.runnerToken!,
        environment: io.environment,
        timeoutMs: options.timeoutMs,
        ...(options.pollIntervalMs ? { pollIntervalMs: options.pollIntervalMs } : {}),
        ...(io.fetchImplementation ? { fetchImplementation: io.fetchImplementation } : {}),
      },
      io
    );
  }

  const loaded = await loadProject(options.manifestPath);
  if (!loaded.ok) {
    for (const message of loaded.messages) io.stderr(message);
    return EXIT_UNUSABLE;
  }
  const content = loaded.manifest;

  if (options.command === "diff") {
    // The baseline is the first path and the candidate is the second, matching
    // `diff old new` everywhere else.
    const candidate = await loadProject(options.outputPath ?? "");
    if (!candidate.ok) {
      for (const message of candidate.messages) io.stderr(message);
      return EXIT_UNUSABLE;
    }
    let consumers: ConsumerContract[] = [];
    if (options.consumersPath) {
      const loaded = await loadConsumerContracts(options.consumersPath);
      if (!loaded.ok) {
        io.stderr(loaded.message);
        return EXIT_UNUSABLE;
      }
      consumers = loaded.contracts;
    }
    const outcome = diffProjects({
      before: content,
      after: candidate.manifest,
      consumers,
      ...(options.failOnBreaking ? { failOnBreaking: true } : {}),
    });
    io.stdout(outcome.text);
    return outcome.failed ? EXIT_FAILURES : EXIT_OK;
  }

  if (options.command === "lint") {
    const outcome = lintProject(content, {
      ...(options.minScoreBasisPoints !== undefined
        ? { minScoreBasisPoints: options.minScoreBasisPoints }
        : {}),
      ...(options.failOnError ? { failOnError: true } : {}),
    });
    io.stdout(outcome.text);
    return outcome.failed ? EXIT_FAILURES : EXIT_OK;
  }

  if (options.command === "mock") {
    const preset = options.scenario
      ? SCENARIO_PRESETS.find((entry) => entry.kind === options.scenario)
      : undefined;
    const server = await startMockServer(content, {
      port: options.port,
      ...(preset
        ? { scenario: { id: "cli", operationKeys: [], ...preset } }
        : {}),
      ...(options.stateful ? { store: createMockStore() } : {}),
    });
    io.stdout(`Mock server for "${content.backend.name}" listening on ${server.url}`);
    io.stdout(`  ${content.endpoints.length} documented endpoints`);
    if (preset) io.stdout(`  scenario: ${preset.name}`);
    if (options.stateful) {
      io.stdout("  stateful: writes are remembered and served back to reads");
    }
    await (io.waitForShutdown ?? waitForSignal)();
    await server.close();
    return EXIT_OK;
  }

  // Contract runs are planned first: a project may contain only contract tests,
  // in which case a missing backend base URL is not an error.
  const contractPlan = planContractRuns(content, io.environment, 
    options.suiteId ? { suiteId: options.suiteId } : {});
  for (const message of contractPlan.errors) io.stderr(`  ${message}`);
  const hasHttpCases = content.testCases.some((testCase) => testCase.enabled);

  if (contractPlan.plans.length > 0 && !hasHttpCases) {
    const runs = await runContractPlans(contractPlan.plans, content, {
      stopOnFailure: options.stopOnFailure,
    });
    return reportRuns(runs, options, io, reportedPathFor(options.manifestPath), content);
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

  if (options.runWorkflows) {
    const plans = selectWorkflows(
      content, options.workflowId ? { workflowId: options.workflowId } : {}
    );
    if (plans.length === 0) {
      io.stderr(options.workflowId
        ? `Workflow "${options.workflowId}" is not in this project or is disabled.`
        : "This project has no enabled workflows.");
      return EXIT_UNUSABLE;
    }
    const executed = await runWorkflows({
      content,
      plans,
      environment: io.environment,
      baseUrl: runtime.baseUrl,
      secretValues: Object.values(runtime.secrets),
      runtimeSecrets: runtime.secrets,
      timeoutMs: options.timeoutMs,
      ...(io.fetchImplementation ? { fetchImplementation: io.fetchImplementation } : {}),
    });
    for (const message of executed.errors) io.stderr(`  ${message}`);
    if (executed.runs.length === 0) return EXIT_UNUSABLE;
    return reportRuns(executed.runs, options, io, reportedPathFor(options.manifestPath), content);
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

  // Presenting a client certificate is opt-in by presence: set the variables
  // and mTLS is used, leave them unset and nothing changes.
  const tls = resolveMutualTls(
    {
      certificateAlias: TLS_CERT_ALIAS,
      keyAlias: TLS_KEY_ALIAS,
      ...(io.environment[`CT_TLS_CA_${TLS_CA_ALIAS}`] ? { caAlias: TLS_CA_ALIAS } : {}),
    },
    io.environment
  );
  if (!tls.ok && io.environment[`CT_TLS_CERT_${TLS_CERT_ALIAS}`]) {
    io.stderr("Client certificate configuration is incomplete:");
    for (const missing of tls.missing) io.stderr(`  ${missing}`);
    return EXIT_UNUSABLE;
  }
  if (tls.ok) io.stdout("  presenting a client certificate (mTLS)");

  const secretValues = Object.values(runtime.secrets);

  // A performance profile repeats the same cases through the same executor.
  // It reports separately rather than producing a run, because the interesting
  // output is a distribution, not a pass/fail list.
  if (options.performanceProfile) {
    const preset = PROFILE_PRESETS.find((entry) =>
      entry.name.toLowerCase().startsWith(options.performanceProfile!)
    );
    if (!preset) {
      io.stderr(`Unknown performance preset "${options.performanceProfile}".`);
      return EXIT_UNUSABLE;
    }
    const outcome = await runPerformanceProfile({
      profile: { id: options.performanceProfile, ...preset },
      cases,
      execute: createProjectExecutor({
        content,
        baseUrl: runtime.baseUrl,
        secretValues,
        ...(io.fetchImplementation ? { fetchImplementation: io.fetchImplementation } : {}),
        ...(tls.ok ? { mutualTls: tls.material } : {}),
      }),
    });
    io.stdout(formatPerformanceReport(outcome.report));
    return outcome.report.failures > 0 ? EXIT_FAILURES : EXIT_OK;
  }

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
    ...(tls.ok ? { mutualTls: tls.material } : {}),
  });

  // Shrinking replays requests, so it runs only when asked for and only after
  // the verdict is already decided — it can never change a pass into a fail.
  const shrunk = options.shrink
    ? await shrinkRunFailures({
        run,
        content,
        execute: createShrinkExecutor({
          timeoutMs: options.timeoutMs,
          ...(io.fetchImplementation ? { fetchImplementation: io.fetchImplementation } : {}),
        }),
      })
    : [];

  return reportRuns([run], options, io, reportedPathFor(options.manifestPath), content, shrunk);
}

/**
 * GitHub resolves SARIF and annotation paths against the repository root, so an
 * absolute path inside the workspace must be made relative to be clickable.
 */
function reportedPathFor(manifestPath: string): string {
  return isAbsolute(manifestPath)
    ? relative(process.cwd(), manifestPath) || manifestPath
    : manifestPath;
}

/**
 * Emits every reporter for one or more runs and returns the process exit code.
 * Contract runs produce one run per contract, so this handles a list.
 */
async function reportRuns(
  runs: readonly ApiTestRun[],
  options: CliOptions,
  io: CliIo,
  reportedPath: string,
  content?: TestingProjectContent,
  shrunk: readonly ShrinkResult[] = []
): Promise<number> {
  if (runs.length === 0) {
    io.stderr("No enabled test cases matched the selection.");
    return EXIT_UNUSABLE;
  }

  const quarantined = content?.quarantine ?? [];
  let thresholdsFailed = false;

  for (const run of runs) {
    if (options.reporters.includes("cli")) io.stdout(formatCliReport(run));

    const note = quarantineNote(run, quarantined);
    if (note) io.stdout(note);

    if (content) {
      const analysis = { ...analyzeRun(run, content), shrunk: [...shrunk] };
      const text = formatRunAnalysis(analysis);
      if (text.trim().length > 0) io.stdout(text);
      if (analysisGateFailed(analysis)) thresholdsFailed = true;
    }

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
  }

  await notifyRuns(runs, options, io);
  const casesPassed = runs.every((run) => exitCodeFor(run, quarantined) === 0);
  return casesPassed && !thresholdsFailed ? EXIT_OK : EXIT_FAILURES;
}

/**
 * Posts a chat summary when asked. A webhook failure is reported but never
 * changes the exit code — a chat outage is not a test result.
 */
async function notifyRuns(
  runs: readonly ApiTestRun[],
  options: CliOptions,
  io: CliIo
): Promise<void> {
  if (!options.notifyUrl) return;

  for (const run of runs) {
    const decision = shouldNotify(run, undefined, options.notifyOn);
    if (!decision.notify) {
      io.stdout(`  notification skipped: ${decision.reason}`);
      continue;
    }
    const posted = await postNotification({
      webhookUrl: options.notifyUrl,
      text: buildNotificationText(run, undefined, decision.reason),
      ...(io.fetchImplementation ? { fetchImplementation: io.fetchImplementation } : {}),
    });
    io.stdout(posted.ok ? "  notification sent" : `  notification failed: ${posted.error}`);
  }
}
