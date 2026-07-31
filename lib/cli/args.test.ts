import { describe, expect, it } from "vitest";
import { parseArgs } from "./args";

describe("parseArgs", () => {
  it("parses a minimal run command", () => {
    const result = parseArgs(["run", "project.json"]);

    expect(result).toEqual({
      ok: true,
      options: {
        command: "run",
        manifestPath: "project.json",
        reporters: ["cli"],
        outputDir: "./test-results",
        timeoutMs: 30_000,
        stopOnFailure: true,
        port: 4_010,
        notifyOn: "on-failure",
      },
    });
  });

  it("parses every option", () => {
    const result = parseArgs([
      "run", "project.json",
      "--suite", "suite-1",
      "--env", "staging",
      "--reporter", "junit,json",
      "--out", "artifacts",
      "--timeout", "5000",
      "--no-stop-on-failure",
    ]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.options).toMatchObject({
      suiteId: "suite-1",
      environment: "staging",
      reporters: ["junit", "json"],
      outputDir: "artifacts",
      timeoutMs: 5_000,
      stopOnFailure: false,
    });
  });

  it("deduplicates reporters and defaults an empty list to cli", () => {
    const duplicated = parseArgs(["run", "p.json", "--reporter", "json,json"]);
    expect(duplicated.ok && duplicated.options.reporters).toEqual(["json"]);

    const empty = parseArgs(["run", "p.json", "--reporter", " "]);
    expect(empty.ok && empty.options.reporters).toEqual(["cli"]);
  });

  it("parses the mock command with a port", () => {
    const result = parseArgs(["mock", "project.json", "--port", "0"]);

    expect(result.ok && result.options).toMatchObject({
      command: "mock",
      manifestPath: "project.json",
      port: 0,
    });
  });

  it("rejects an out-of-range port", () => {
    expect(parseArgs(["mock", "p.json", "--port", "99999"]).ok).toBe(false);
  });

  it("parses notification options", () => {
    const result = parseArgs([
      "run", "p.json", "--notify", "https://hooks.example.com/x", "--notify-on", "always",
    ]);

    expect(result.ok && result.options).toMatchObject({
      notifyUrl: "https://hooks.example.com/x",
      notifyOn: "always",
    });
  });

  it("rejects an unknown notify-on value rather than defaulting silently", () => {
    expect(parseArgs(["run", "p.json", "--notify-on", "sometimes"]).ok).toBe(false);
  });

  it("rejects unusable input rather than guessing", () => {
    expect(parseArgs([]).ok).toBe(false);
    expect(parseArgs(["walk", "p.json"]).ok).toBe(false);
    expect(parseArgs(["run"]).ok).toBe(false);
    expect(parseArgs(["run", "a.json", "b.json"]).ok).toBe(false);
    expect(parseArgs(["run", "p.json", "--reporter", "smoke"]).ok).toBe(false);
    expect(parseArgs(["run", "p.json", "--timeout", "10"]).ok).toBe(false);
    expect(parseArgs(["run", "p.json", "--suite"]).ok).toBe(false);
    expect(parseArgs(["run", "p.json", "--unknown", "x"]).ok).toBe(false);
  });

  it("treats a missing value followed by another flag as an error", () => {
    const result = parseArgs(["run", "p.json", "--suite", "--env", "staging"]);

    expect(result).toMatchObject({ ok: false });
  });
});
