import { describe, expect, it } from "vitest";
import type { ApiTestRun } from "./types";
import {
  createReportArtifact,
  serializeHtml,
  serializeJunit,
} from "./report-export";

function runFixture(): ApiTestRun {
  return {
    id: "run-123456789",
    backendId: "backend-1",
    name: 'Smoke <suite> & "release"',
    trigger: "ci",
    status: "failed",
    startedAt: "2026-07-22T12:00:00.000Z",
    completedAt: "2026-07-22T12:00:01.250Z",
    durationMs: 1_250,
    total: 3,
    passed: 1,
    failed: 1,
    errors: 0,
    skipped: 1,
    results: [
      {
        id: "result-1",
        testCaseId: "case-1",
        endpointId: "endpoint-1",
        testCaseName: "returns <200>",
        status: "failed",
        startedAt: "2026-07-22T12:00:00.000Z",
        completedAt: "2026-07-22T12:00:01.250Z",
        durationMs: 1_250,
        request: {
          method: "GET",
          url: "https://api.example.test/users?token=[REDACTED]",
          headers: { authorization: "[REDACTED]" },
        },
        response: {
          status: 500,
          headers: {},
          body: { message: "bad <response>" },
          durationMs: 1_250,
        },
        assertionResults: [
          {
            assertionId: "assertion-1",
            label: "status is 200",
            kind: "status-equals",
            passed: false,
            expected: 200,
            actual: 500,
            message: "Expected 200 & received 500",
          },
        ],
      },
      {
        id: "result-2",
        testCaseId: "case-2",
        endpointId: "endpoint-1",
        testCaseName: "health check",
        status: "passed",
        startedAt: "2026-07-22T12:00:00.000Z",
        completedAt: "2026-07-22T12:00:00.000Z",
        durationMs: 0,
        assertionResults: [],
      },
      {
        id: "result-3",
        testCaseId: "case-3",
        endpointId: "endpoint-1",
        testCaseName: "cleanup",
        status: "skipped",
        startedAt: "2026-07-22T12:00:01.250Z",
        completedAt: "2026-07-22T12:00:01.250Z",
        durationMs: 0,
        assertionResults: [],
        error: "Skipped after failure",
      },
    ],
  };
}

describe("report exports", () => {
  it("serializes a standards-shaped JUnit report with escaped evidence", () => {
    const xml = serializeJunit(runFixture());
    expect(xml).toContain('<testsuite name="Smoke &lt;suite&gt; &amp; &quot;release&quot;"');
    expect(xml).toContain('failures="1" errors="0" skipped="1"');
    expect(xml).toContain("<failure");
    expect(xml).toContain("<skipped");
    expect(xml).toContain("[REDACTED]");
    expect(xml).not.toContain("<response>");
  });

  it("creates readable HTML without allowing report content to become markup", () => {
    const html = serializeHtml(runFixture());
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("Smoke &lt;suite&gt; &amp; &quot;release&quot;");
    expect(html).toContain("bad &lt;response&gt;");
    expect(html).not.toContain("bad <response>");
  });

  it("provides stable format-specific filenames and content types", () => {
    const run = runFixture();
    expect(createReportArtifact(run, "json")).toMatchObject({
      filename: "smoke-suite-release-run-1234.json",
      mimeType: "application/json;charset=utf-8",
    });
    expect(createReportArtifact(run, "junit").filename).toMatch(/\.xml$/);
    expect(createReportArtifact(run, "html").filename).toMatch(/\.html$/);
  });
});
