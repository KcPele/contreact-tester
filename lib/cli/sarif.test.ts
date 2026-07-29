import { describe, expect, it } from "vitest";
import { caseResult, testRun } from "@/lib/testing/analytics-test-fixtures";
import { githubAnnotations, githubSummary, isGithubActions } from "./annotations";
import { serializeSarif } from "./sarif";

function run() {
  return testRun("run-1", [
    caseResult("passing", "passed"),
    caseResult("failing", "failed"),
    caseResult("broken", "error"),
    caseResult("ignored", "skipped"),
  ]);
}

describe("serializeSarif", () => {
  it("emits a valid SARIF 2.1.0 envelope", () => {
    const document = JSON.parse(serializeSarif(run(), "project.json")) as Record<string, unknown>;

    expect(document.version).toBe("2.1.0");
    expect(document.$schema).toContain("sarif-schema-2.1.0");
    expect(Array.isArray(document.runs)).toBe(true);
  });

  it("reports only non-passing cases, and never a passing one", () => {
    const document = JSON.parse(serializeSarif(run(), "project.json")) as {
      runs: Array<{ results: Array<{ ruleId: string; level: string }> }>;
    };
    const results = document.runs[0].results;

    expect(results.map((entry) => entry.level).sort()).toEqual(["error", "error", "note"]);
    expect(results.some((entry) => entry.ruleId.includes("passing"))).toBe(false);
  });

  it("anchors every finding to the manifest that produced it", () => {
    const document = JSON.parse(serializeSarif(run(), "suites/api.json")) as {
      runs: Array<{ results: Array<{ locations: Array<{ physicalLocation: { artifactLocation: { uri: string } } }> }> }>;
    };

    for (const result of document.runs[0].results) {
      expect(result.locations[0].physicalLocation.artifactLocation.uri).toBe("suites/api.json");
    }
  });

  it("produces an empty result set for a fully passing run", () => {
    const passing = testRun("run-2", [caseResult("a", "passed")]);
    const document = JSON.parse(serializeSarif(passing, "project.json")) as {
      runs: Array<{ results: unknown[] }>;
    };

    expect(document.runs[0].results).toEqual([]);
  });
});

describe("github annotations", () => {
  it("only activates inside GitHub Actions", () => {
    expect(isGithubActions({ GITHUB_ACTIONS: "true" })).toBe(true);
    expect(isGithubActions({ GITHUB_ACTIONS: "false" })).toBe(false);
    expect(isGithubActions({})).toBe(false);
  });

  it("emits one error command per failing assertion", () => {
    const lines = githubAnnotations(run(), "project.json");

    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line.startsWith("::error ")).toBe(true);
  });

  it("escapes newlines and delimiters so a message cannot break the command", () => {
    const nasty = testRun("run-3", [
      {
        ...caseResult("weird", "error"),
        error: "line one\nline two, with: colon",
      },
    ]);

    const [line] = githubAnnotations(nasty, "project.json");

    expect(line).not.toContain("\n");
    expect(line).toContain("%0A");
  });

  it("summarises counts for the job page", () => {
    expect(githubSummary(run())).toContain("passed");
  });
});
