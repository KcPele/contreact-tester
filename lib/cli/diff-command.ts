import {
  canDeployProvider,
  CONSUMER_VIOLATION_LABELS,
  type ConsumerContract,
} from "@/lib/contracts-api/consumer-contract";
import { diffApiVersions, formatSpecDiff } from "@/lib/spec-diff/spec-diff";
import type { TestingProjectContent } from "@/lib/testing/project-manifest";
import { portableEndpointToConfig } from "./portable-endpoint";

/**
 * The pre-deploy question, answered in CI.
 *
 * Two checks that answer different halves of it. The diff says what changed and
 * who it would break in general; the consumer verification says whether anyone
 * actually depends on what changed. A team with no recorded consumers still
 * gets the first, which is why they are separate outputs rather than one score.
 */

export type DiffOutcome = {
  text: string;
  failed: boolean;
  breaking: number;
  violations: number;
};

export function diffProjects(input: {
  before: TestingProjectContent;
  after: TestingProjectContent;
  consumers?: readonly ConsumerContract[];
  failOnBreaking?: boolean;
}): DiffOutcome {
  const report = diffApiVersions({
    before: input.before.endpoints.map(portableEndpointToConfig),
    after: input.after.endpoints.map(portableEndpointToConfig),
  });
  const lines = [formatSpecDiff(report)];
  let failed = Boolean(input.failOnBreaking) && report.breaking > 0;

  const contracts = input.consumers ?? [];
  let violations = 0;
  if (contracts.length > 0) {
    const decision = canDeployProvider({
      contracts,
      provider: input.after.endpoints.map(portableEndpointToConfig),
    });
    violations = decision.totalViolations;
    lines.push("", "Consumer contracts", "");
    for (const verification of decision.verifications) {
      lines.push(
        `  ${verification.safeToDeploy ? "OK  " : "FAIL"}  ${verification.consumerName} — ${verification.violations.length} violation(s), ${verification.verified} expectation(s) verified`
      );
      for (const violation of verification.violations) {
        lines.push(
          `          ${CONSUMER_VIOLATION_LABELS[violation.kind]}: ${violation.detail}`,
          `          ${violation.consumerImpact}`
        );
      }
      if (verification.unverifiable.length > 0) {
        lines.push(
          `          ${verification.unverifiable.length} expectation(s) could not be verified — the provider documents no schema for them.`
        );
      }
    }
    // A recorded consumer that would break blocks the deploy regardless of the
    // breaking-change flag: this is not a style question.
    if (!decision.safeToDeploy) failed = true;
    lines.push(
      "",
      decision.safeToDeploy
        ? `  Safe to deploy against ${decision.consumersChecked} recorded consumer(s).`
        : `  NOT safe to deploy: ${decision.totalViolations} violation(s).`
    );
  } else {
    lines.push(
      "",
      "  No consumer contracts supplied, so nothing is known about who depends on this."
    );
  }

  return { text: lines.join("\n"), failed, breaking: report.breaking, violations };
}
