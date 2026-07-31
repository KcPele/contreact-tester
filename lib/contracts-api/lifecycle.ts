import { compareCodeUnits } from "@/lib/testing/deterministic-order";
import type { SpecDiffReport } from "@/lib/spec-diff/types";

/**
 * Contracts as versioned artifacts.
 *
 * A spec file in a repo has no version policy: it is edited, and consumers find
 * out by breaking. Treating it as a released artifact means a version number
 * that *means* something, a deprecation window with a date on it, and a record
 * of who decided.
 *
 * The version bump is **derived from the diff, not chosen**. Given the change
 * classification we already compute, letting someone type "1.0.1" over a
 * breaking change would make the number decorative.
 */

export type VersionBump = "major" | "minor" | "patch";

export type SemanticVersion = { major: number; minor: number; patch: number };

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

export function parseVersion(value: string): SemanticVersion | undefined {
  const match = VERSION.exec(value.trim());
  if (!match) return undefined;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

export function formatVersion(version: SemanticVersion): string {
  return `${version.major}.${version.minor}.${version.patch}`;
}

/**
 * Breaking changes force a major bump; additive ones a minor. Nothing else is
 * a patch — for an API contract, "patch" means the shape did not change at all.
 */
export function requiredBump(report: SpecDiffReport): VersionBump {
  if (report.breaking > 0) return "major";
  if (report.additive > 0) return "minor";
  return "patch";
}

export function applyBump(version: SemanticVersion, bump: VersionBump): SemanticVersion {
  if (bump === "major") return { major: version.major + 1, minor: 0, patch: 0 };
  if (bump === "minor") return { major: version.major, minor: version.minor + 1, patch: 0 };
  return { major: version.major, minor: version.minor, patch: version.patch + 1 };
}

export type VersionProposal = {
  current: string;
  proposed: string;
  bump: VersionBump;
  reason: string;
  /** A version the author picked that the diff does not support. */
  rejected?: string;
};

export function proposeVersion(input: {
  current: string;
  report: SpecDiffReport;
  requested?: string;
}): VersionProposal {
  const parsed = parseVersion(input.current) ?? { major: 0, minor: 0, patch: 0 };
  const bump = requiredBump(input.report);
  const proposed = formatVersion(applyBump(parsed, bump));
  const reason =
    bump === "major"
      ? `${input.report.breaking} breaking change(s) require a major version.`
      : bump === "minor"
        ? `${input.report.additive} additive change(s) require a minor version.`
        : "No contract change was detected.";

  if (!input.requested || input.requested === proposed) {
    return { current: input.current, proposed, bump, reason };
  }

  // A requested version is accepted only if it is at least as strong as the
  // diff demands. Under-numbering a breaking change is the failure this exists
  // to prevent; over-numbering is a judgement call and allowed.
  const wanted = parseVersion(input.requested);
  const acceptable =
    wanted &&
    (bump === "major"
      ? wanted.major > parsed.major
      : bump === "minor"
        ? wanted.major > parsed.major || wanted.minor > parsed.minor
        : true);

  return acceptable
    ? { current: input.current, proposed: input.requested, bump, reason }
    : {
        current: input.current,
        proposed,
        bump,
        reason,
        rejected: input.requested,
      };
}

export type DeprecationStatus = "active" | "deprecated" | "sunset";

export type Deprecation = {
  id: string;
  /** `GET /posts/{id}` — the same operation key used everywhere else. */
  operationKey: string;
  /** When it was marked, ISO 8601. */
  deprecatedAt: string;
  /** The date after which it may be removed, ISO 8601. */
  sunsetAt: string;
  reason: string;
  replacement?: string;
  declaredBy: string;
};

export type DeprecationView = Deprecation & {
  status: DeprecationStatus;
  /** Negative once the sunset date has passed. */
  daysRemaining: number;
  /** True when the window has expired but the operation still exists. */
  overdue: boolean;
};

/** A window shorter than this is not a migration window, it is a notice. */
export const MINIMUM_DEPRECATION_DAYS = 30;

export function deprecationView(
  deprecation: Deprecation,
  input: { now: Date; stillPresent: boolean }
): DeprecationView {
  const sunset = Date.parse(deprecation.sunsetAt);
  const daysRemaining = Math.ceil((sunset - input.now.getTime()) / 86_400_000);
  const status: DeprecationStatus = daysRemaining > 0 ? "deprecated" : "sunset";
  return {
    ...deprecation,
    status,
    daysRemaining,
    // Past its date and still shipping: either remove it or extend the window
    // honestly. Silently leaving it is how a deprecation becomes meaningless.
    overdue: daysRemaining <= 0 && input.stillPresent,
  };
}

export type DeprecationPolicyIssue = {
  operationKey: string;
  detail: string;
};

/**
 * Checks a release against the deprecation policy.
 *
 * Removing an operation that was never deprecated is the violation this is for:
 * it is the change that breaks a consumer with no warning at all.
 */
export function checkDeprecationPolicy(input: {
  report: SpecDiffReport;
  deprecations: readonly Deprecation[];
  now: Date;
}): DeprecationPolicyIssue[] {
  const byKey = new Map(input.deprecations.map((entry) => [entry.operationKey, entry]));
  const issues: DeprecationPolicyIssue[] = [];

  for (const change of input.report.changes) {
    if (change.kind !== "operation-removed") continue;
    const deprecation = byKey.get(change.operationKey);
    if (!deprecation) {
      issues.push({
        operationKey: change.operationKey,
        detail: "Removed without ever being deprecated. Consumers get no warning.",
      });
      continue;
    }
    if (Date.parse(deprecation.sunsetAt) > input.now.getTime()) {
      issues.push({
        operationKey: change.operationKey,
        detail: `Removed before its sunset date of ${deprecation.sunsetAt.slice(0, 10)}.`,
      });
    }
  }

  return issues.sort((left, right) => compareCodeUnits(left.operationKey, right.operationKey));
}
