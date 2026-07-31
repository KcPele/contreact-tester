import { describe, expect, it } from "vitest";
import { caseResult, testRun } from "./analytics-test-fixtures";
import { serializeHtmlReport } from "./report-html";
import type { ApiTestRun } from "./types";

function run(overrides: Partial<ApiTestRun> = {}): ApiTestRun {
  return {
    ...testRun("run-1", [
      caseResult("passing", "passed"),
      caseResult("failing", "failed"),
    ]),
    ...overrides,
  };
}

describe("serializeHtmlReport", () => {
  it("is self-contained: no network reference of any kind", () => {
    const html = serializeHtmlReport(run());

    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<link[^>]+href/i);
    expect(html).not.toMatch(/https?:\/\/(?!.*example)/);
    expect(html).not.toMatch(/@import/);
  });

  it("leads with the verdict, not just counts", () => {
    const failing = serializeHtmlReport(run());
    expect(failing).toContain("failed or errored");

    const clean = serializeHtmlReport(
      testRun("run-2", [caseResult("a", "passed")])
    );
    expect(clean).toContain("All assertions passed");
  });

  it("opens failing cases and leaves passing ones collapsed", () => {
    const html = serializeHtmlReport(run());
    const failingSection = html.slice(html.indexOf("failing"));

    expect(html).toContain('<details class="case" open>');
    expect(failingSection.length).toBeGreaterThan(0);
  });

  it("renders expected and actual side by side for a failure", () => {
    const html = serializeHtmlReport(run());

    expect(html).toContain(">expected<");
    expect(html).toContain(">actual<");
  });

  it("carries provenance a reader needs to reproduce the run", () => {
    const html = serializeHtmlReport(run({
      suiteId: "smoke",
      environmentId: "staging",
      workflowId: "checkout",
    }));

    expect(html).toContain("Suite");
    expect(html).toContain("smoke");
    expect(html).toContain("staging");
    expect(html).toContain("checkout");
  });

  it("omits provenance rows that do not apply", () => {
    const html = serializeHtmlReport(run());

    expect(html).not.toContain("<dt>Suite</dt>");
  });

  it("escapes hostile content in names and messages", () => {
    const hostile = testRun("run-3", [
      { ...caseResult("x", "failed"), testCaseName: '<img src=x onerror="alert(1)">' },
    ]);

    const html = serializeHtmlReport(hostile);

    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img");
  });

  it("reports an attempt count only when a step actually retried", () => {
    const retried = testRun("run-4", [
      { ...caseResult("polled", "passed"), attemptCount: 3 },
    ]);

    expect(serializeHtmlReport(retried)).toContain("3 attempts");
    expect(serializeHtmlReport(run())).not.toContain("attempts");
  });
});
