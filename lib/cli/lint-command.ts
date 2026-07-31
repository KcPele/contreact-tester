import { formatSpecQualityReport, lintSpecQuality } from "@/lib/testing/spec-quality";
import type { TestingProjectContent } from "@/lib/testing/project-manifest";
import { portableEndpointToConfig } from "./portable-endpoint";

/**
 * The spec quality gate.
 *
 * Generating tests from an incomplete spec produces confident, incomplete
 * coverage — everything passes and nothing was written for the statuses the
 * spec never declared. Running the lint in the same pipeline as the tests keeps
 * the two honest about each other: coverage cannot mean more than the
 * documentation it was derived from.
 */

export type LintOutcome = {
  /** Report text for stdout. */
  text: string;
  /** True when the run should fail the build. */
  failed: boolean;
  scoreBasisPoints: number | null;
};

/**
 * Rules the portable format cannot answer.
 *
 * Descriptions and examples are value-bearing evidence, so a committed project
 * deliberately excludes them. Scoring them headlessly would report a
 * documentation gap the source spec does not have, and a gate that fails for a
 * reason nobody can fix is a gate that gets removed.
 */
const RULES_NOT_IN_A_PORTABLE_PROJECT = [
  "parameter-description",
  "response-description",
  "response-example",
] as const;

export function lintProject(
  content: TestingProjectContent,
  options: { minScoreBasisPoints?: number; failOnError?: boolean } = {}
): LintOutcome {
  const endpoints = content.endpoints.map(portableEndpointToConfig);
  const report = lintSpecQuality(endpoints, {
    skipRules: RULES_NOT_IN_A_PORTABLE_PROJECT,
  });
  const lines = [
    formatSpecQualityReport(report),
    "",
    "  Descriptions and examples are not scored here: a committed project excludes",
    "  them by design. The app scores them against the imported spec.",
  ];

  let failed = false;
  if (options.minScoreBasisPoints !== undefined) {
    if (report.scoreBasisPoints === null) {
      // A project with nothing checkable cannot satisfy a minimum score, and
      // silently passing it would make the gate meaningless.
      failed = true;
      lines.push(
        "",
        `  Gate: no endpoint documented anything to score, so the ${(options.minScoreBasisPoints / 100).toFixed(1)}% minimum cannot be met.`
      );
    } else {
      failed = report.scoreBasisPoints < options.minScoreBasisPoints;
      lines.push(
        "",
        `  Gate: ${(report.scoreBasisPoints / 100).toFixed(1)}% against a ${(options.minScoreBasisPoints / 100).toFixed(1)}% minimum — ${failed ? "FAIL" : "PASS"}`
      );
    }
  }
  if (options.failOnError && report.counts.error > 0) {
    failed = true;
    lines.push(`  Gate: ${report.counts.error} error-level finding(s) — FAIL`);
  }

  return { text: lines.join("\n"), failed, scoreBasisPoints: report.scoreBasisPoints };
}
