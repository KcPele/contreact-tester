#!/usr/bin/env node
import { runCli } from "@/lib/cli/main";

const code = await runCli(process.argv.slice(2), {
  stdout: (line) => process.stdout.write(`${line}\n`),
  stderr: (line) => process.stderr.write(`${line}\n`),
  environment: process.env,
});

process.exitCode = code;
