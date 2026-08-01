import { z } from "zod";
import { parseShard } from "./selection";

export const REPORTERS = ["cli", "json", "junit", "html", "sarif"] as const;
export type Reporter = (typeof REPORTERS)[number];

export type CliCommand = "run" | "mock" | "unpack" | "pack" | "lint" | "diff" | "agent";

export type CliOptions = {
  command: CliCommand;
  /** Manifest file or committed project directory. */
  manifestPath: string;
  /** Destination for `unpack`/`pack`. */
  outputPath?: string;
  suiteId?: string;
  environment?: string;
  reporters: Reporter[];
  outputDir: string;
  timeoutMs: number;
  stopOnFailure: boolean;
  /** `mock` only. 0 asks the OS for a free port. */
  port: number;
  /** `run` only: 1-based shard, e.g. `{ index: 2, total: 3 }`. */
  shard?: { index: number; total: number };
  /** `run` only: changed files used to narrow the run. */
  changedPaths?: string[];
  /** `run` only: run workflows instead of standalone cases. */
  workflowId?: string;
  runWorkflows?: boolean;
  /** `run` only: post a summary to a chat webhook. */
  notifyUrl?: string;
  notifyOn: "always" | "on-failure";
  /** `run` only: minimise each failing request before reporting it. */
  shrink?: boolean;
  /** `lint` only: minimum spec quality score in basis points. */
  minScoreBasisPoints?: number;
  /** `lint` only: fail on any error-level finding regardless of score. */
  failOnError?: boolean;
  /** `diff` only: fail the build on any breaking change. */
  failOnBreaking?: boolean;
  /** `diff` only: path to recorded consumer contracts. */
  consumersPath?: string;
  /** `mock` only: virtualisation scenario to serve. */
  scenario?: string;
  /** `mock` only: remember what was written so a create is readable. */
  stateful?: boolean;
  /** `run` only: execute under a performance profile instead of once. */
  performanceProfile?: string;
  /** `agent` only: control plane URL and runner token. */
  serverUrl?: string;
  runnerToken?: string;
  pollIntervalMs?: number;
};

export type ArgsResult =
  | { ok: true; options: CliOptions }
  | { ok: false; message: string };

const HELP = `contract-tester — run a portable testing project headlessly

Usage:
  contract-tester run <project> [options]
  contract-tester mock <project> [--port <n>]
  contract-tester lint <project> [--min-score <percent>] [--fail-on-error]
  contract-tester diff <baseline> <project> [--consumers <file>] [--fail-on-breaking]
  contract-tester agent --server <url> --token <token>
  contract-tester unpack <manifest.json> <directory>
  contract-tester pack <directory> <manifest.json>

<project> is either a manifest file or a committed project directory.

Options:
  --suite <id>          Run one suite instead of every enabled case
  --env <name>          Environment to activate from the manifest
  --reporter <list>     Comma-separated: cli,json,junit,html,sarif (default: cli)
  --out <dir>           Directory for file reporters (default: ./test-results)
  --timeout <ms>        Per-case timeout (default: 30000)
  --no-stop-on-failure  Continue after the first failure
  --port <n>            Mock server port (mock only; default: 4010)
  --scenario <name>     Mock scenario: documented|slow|error|rate-limited|
                        unavailable|empty (mock only; default: documented)
  --stateful            Mock remembers writes, so a create is readable back
  --server <url>        Control plane URL (agent only)
  --token <token>       Runner token from Testing → Contracts (agent only)
  --poll <ms>           Poll interval, 1000-300000 (agent only; default: 5000)
  --shard <i/n>         Run only shard i of n (order preserved)
  --changed <list>      Comma-separated changed files; narrows the run
  --workflows           Run the project's enabled workflows
  --workflow <id>       Run one workflow by id
  --notify <url>        Post a run summary to an https chat webhook
  --notify-on <when>    always | on-failure (default: on-failure)
  --shrink              Minimise each failing request before reporting it
  --perf <preset>       Repeat the suite under load: smoke|baseline|sustained
  --min-score <percent> Fail the lint below this spec quality score (lint only)
  --fail-on-error       Fail the lint on any error-level finding (lint only)
  --consumers <file>    Consumer contracts JSON to verify against (diff only)
  --fail-on-breaking    Fail on any breaking API change (diff only)
  -h, --help            Show this help

Environment:
  CT_BASE_URL_<REF>     Base URL for the manifest's backend reference
  CT_SECRET_<ALIAS>     Value for each secret alias the manifest declares

Exit codes:
  0  every assertion passed
  1  at least one case failed or errored
  2  the run could not start (bad arguments, manifest, or configuration)
`;

const reporterSchema = z.enum(REPORTERS);

function parseReporters(value: string): ArgsResult | Reporter[] {
  const requested = value.split(",").map((entry) => entry.trim()).filter(Boolean);
  const parsed: Reporter[] = [];
  for (const entry of requested) {
    const result = reporterSchema.safeParse(entry);
    if (!result.success) {
      return { ok: false, message: `Unknown reporter "${entry}". Expected one of: ${REPORTERS.join(", ")}` };
    }
    if (!parsed.includes(result.data)) parsed.push(result.data);
  }
  return parsed.length > 0 ? parsed : ["cli"];
}

export function helpText(): string {
  return HELP;
}

export function parseArgs(argv: readonly string[]): ArgsResult {
  if (argv.length === 0 || argv.includes("-h") || argv.includes("--help")) {
    return { ok: false, message: HELP };
  }
  const [command, ...rest] = argv;
  const commands: CliCommand[] = ["run", "mock", "unpack", "pack", "lint", "diff", "agent"];
  if (!commands.includes(command as CliCommand)) {
    return {
      ok: false,
      message: `Unknown command "${command}". Expected one of: ${commands.join(", ")}.\n\n${HELP}`,
    };
  }

  const positional: string[] = [];
  const options: CliOptions = {
    command: command as CliCommand,
    manifestPath: "",
    reporters: ["cli"],
    outputDir: "./test-results",
    timeoutMs: 30_000,
    stopOnFailure: true,
    port: 4_010,
    notifyOn: "on-failure",
  };

  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index];
    if (!argument.startsWith("--")) {
      positional.push(argument);
      continue;
    }
    if (argument === "--no-stop-on-failure") {
      options.stopOnFailure = false;
      continue;
    }
    if (argument === "--workflows") {
      options.runWorkflows = true;
      continue;
    }
    if (argument === "--shrink") {
      options.shrink = true;
      continue;
    }
    if (argument === "--fail-on-error") {
      options.failOnError = true;
      continue;
    }
    if (argument === "--fail-on-breaking") {
      options.failOnBreaking = true;
      continue;
    }
    if (argument === "--stateful") {
      options.stateful = true;
      continue;
    }
    const value = rest[index + 1];
    if (value === undefined || value.startsWith("--")) {
      return { ok: false, message: `Option ${argument} requires a value.` };
    }
    index += 1;
    switch (argument) {
      case "--suite":
        options.suiteId = value;
        break;
      case "--env":
        options.environment = value;
        break;
      case "--out":
        options.outputDir = value;
        break;
      case "--reporter": {
        const reporters = parseReporters(value);
        if (!Array.isArray(reporters)) return reporters;
        options.reporters = reporters;
        break;
      }
      case "--shard": {
        const shard = parseShard(value);
        if (!shard) {
          return { ok: false, message: "--shard must look like 2/3 with 1 <= i <= n." };
        }
        options.shard = shard;
        break;
      }
      case "--workflow": {
        options.workflowId = value;
        options.runWorkflows = true;
        break;
      }
      case "--notify": {
        options.notifyUrl = value;
        break;
      }
      case "--notify-on": {
        if (value !== "always" && value !== "on-failure") {
          return { ok: false, message: "--notify-on must be always or on-failure." };
        }
        options.notifyOn = value;
        break;
      }
      case "--perf": {
        const presets = ["smoke", "baseline", "sustained"];
        if (!presets.includes(value)) {
          return { ok: false, message: `--perf must be one of: ${presets.join(", ")}` };
        }
        options.performanceProfile = value;
        break;
      }
      case "--server": {
        options.serverUrl = value;
        break;
      }
      case "--token": {
        options.runnerToken = value;
        break;
      }
      case "--poll": {
        const poll = z.coerce.number().int().min(1_000).max(300_000).safeParse(value);
        if (!poll.success) {
          return { ok: false, message: "--poll must be between 1000 and 300000 ms." };
        }
        options.pollIntervalMs = poll.data;
        break;
      }
      case "--scenario": {
        const scenarios = [
          "documented", "slow", "error", "rate-limited", "unavailable", "empty",
        ];
        if (!scenarios.includes(value)) {
          return { ok: false, message: `--scenario must be one of: ${scenarios.join(", ")}` };
        }
        options.scenario = value;
        break;
      }
      case "--consumers": {
        options.consumersPath = value;
        break;
      }
      case "--min-score": {
        const score = z.coerce.number().min(0).max(100).safeParse(value);
        if (!score.success) {
          return { ok: false, message: "--min-score must be a percentage between 0 and 100." };
        }
        options.minScoreBasisPoints = Math.round(score.data * 100);
        break;
      }
      case "--changed": {
        options.changedPaths = value.split(",").map((entry) => entry.trim()).filter(Boolean);
        break;
      }
      case "--port": {
        const port = z.coerce.number().int().min(0).max(65_535).safeParse(value);
        if (!port.success) {
          return { ok: false, message: "--port must be an integer between 0 and 65535." };
        }
        options.port = port.data;
        break;
      }
      case "--timeout": {
        const timeout = z.coerce.number().int().min(1_000).max(600_000).safeParse(value);
        if (!timeout.success) {
          return { ok: false, message: "--timeout must be an integer between 1000 and 600000." };
        }
        options.timeoutMs = timeout.data;
        break;
      }
      default:
        return { ok: false, message: `Unknown option ${argument}.` };
    }
  }

  // `agent` takes no project: its work arrives from the control plane.
  if (options.command === "agent") {
    if (positional.length !== 0) {
      return { ok: false, message: `agent takes no project path.\n\n${HELP}` };
    }
    if (!options.serverUrl || !options.runnerToken) {
      return { ok: false, message: "agent requires --server and --token." };
    }
    return { ok: true, options };
  }

  const expected =
    options.command === "unpack" || options.command === "pack" || options.command === "diff"
      ? 2
      : 1;
  if (positional.length !== expected) {
    return {
      ok: false,
      message: expected === 2
        ? `${options.command} expects two paths.\n\n${HELP}`
        : `Expected exactly one project path.\n\n${HELP}`,
    };
  }
  options.manifestPath = positional[0];
  if (expected === 2) options.outputPath = positional[1];
  return { ok: true, options };
}
