import type { ApiTestRun, TestCaseRunResult } from "@/lib/testing/types";

/**
 * SARIF 2.1.0 output.
 *
 * GitHub renders SARIF natively in its code-scanning surface, so a failing
 * contract check appears alongside other static findings instead of being
 * buried in a log. JUnit covers the test-report surface; SARIF covers this one.
 */

const SARIF_VERSION = "2.1.0";
const SCHEMA =
  "https://raw.githubusercontent.com/oasis-tcs/sarif-spec/master/Schemata/sarif-schema-2.1.0.json";

type SarifResult = {
  ruleId: string;
  level: "error" | "warning" | "note";
  message: { text: string };
  locations: Array<{
    physicalLocation: { artifactLocation: { uri: string } };
  }>;
};

function levelFor(status: TestCaseRunResult["status"]): SarifResult["level"] | undefined {
  if (status === "failed") return "error";
  if (status === "error") return "error";
  if (status === "skipped") return "note";
  return undefined;
}

function messageFor(result: TestCaseRunResult): string {
  const failed = result.assertionResults.filter((assertion) => !assertion.passed);
  if (failed.length > 0) {
    return `${result.testCaseName}: ${failed.map((assertion) => assertion.message).join("; ")}`;
  }
  return `${result.testCaseName}: ${result.error ?? result.status}`;
}

export function serializeSarif(run: ApiTestRun, manifestUri: string): string {
  const results: SarifResult[] = [];
  for (const result of run.results) {
    const level = levelFor(result.status);
    if (!level) continue;
    results.push({
      ruleId: `api-test/${result.testCaseId}`,
      level,
      message: { text: messageFor(result) },
      locations: [{ physicalLocation: { artifactLocation: { uri: manifestUri } } }],
    });
  }

  return JSON.stringify(
    {
      $schema: SCHEMA,
      version: SARIF_VERSION,
      runs: [
        {
          tool: {
            driver: {
              name: "contract-tester",
              informationUri: "https://github.com/",
              rules: run.results.map((result) => ({
                id: `api-test/${result.testCaseId}`,
                name: result.testCaseName,
                shortDescription: { text: result.testCaseName },
              })),
            },
          },
          results,
        },
      ],
    },
    null,
    2
  );
}
