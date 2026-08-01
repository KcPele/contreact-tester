import { compareCodeUnits } from "./deterministic-order";

/**
 * Which targets are production, and what that costs you.
 *
 * A test suite pointed at production is not automatically wrong — a smoke test
 * after a deploy is exactly that — but it is a different decision from running
 * against staging, and the difference has to be visible before the request goes
 * out rather than in the incident review.
 *
 * Classification is by **URL**, because the URL is the thing that decides where
 * traffic actually lands. A label saying "staging" on a base URL pointing at
 * the production host protects nobody.
 */

export type EnvironmentClass = "local" | "development" | "staging" | "production" | "unknown";

export type EnvironmentAssessment = {
  environment: EnvironmentClass;
  /** True when running here needs an explicit approval. */
  requiresApproval: boolean;
  reason: string;
};

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0", "host.docker.internal"]);
const NON_PRODUCTION = /\b(dev|develop|development|test|testing|qa|uat|sandbox|staging|stage|preview|preprod|pre-prod)\b/;
const EXPLICIT_PRODUCTION = /\b(prod|production|live)\b/;

/**
 * Unknown means production.
 *
 * The alternative — assuming a host nobody classified is safe — is how a load
 * test ends up against real customers. An unrecognised host therefore needs the
 * same approval production does, and the reason says exactly why.
 */
export function classifyTarget(baseUrl: string): EnvironmentAssessment {
  let host: string;
  try {
    host = new URL(baseUrl).hostname.toLowerCase();
  } catch {
    return {
      environment: "unknown",
      requiresApproval: true,
      reason: "The target is not a URL this tool can classify, so it is treated as production.",
    };
  }

  if (LOCAL_HOSTS.has(host) || host.endsWith(".local") || host.endsWith(".localhost")) {
    return {
      environment: "local",
      requiresApproval: false,
      reason: "Loopback or a local hostname.",
    };
  }

  // A host that says staging is taken at its word; a host that says nothing is
  // not. The asymmetry is deliberate — the cost of the two mistakes differs.
  if (NON_PRODUCTION.test(host)) {
    const environment: EnvironmentClass = /\b(staging|stage|preprod|pre-prod|uat)\b/.test(host)
      ? "staging"
      : "development";
    return {
      environment,
      requiresApproval: false,
      reason: `The hostname identifies itself as ${environment}.`,
    };
  }

  if (EXPLICIT_PRODUCTION.test(host)) {
    return {
      environment: "production",
      requiresApproval: true,
      reason: "The hostname identifies itself as production.",
    };
  }

  return {
    environment: "unknown",
    requiresApproval: true,
    reason:
      "Nothing in the hostname says this is a non-production environment, so it is treated as production.",
  };
}

export type ProductionApproval = {
  id: string;
  backendId: string;
  /** The exact target approved. An approval is not portable across hosts. */
  baseUrl: string;
  approvedBy: string;
  approvedAt: string;
  expiresAt: string;
  reason: string;
};

/** Long enough to run a suite, short enough not to become permanent. */
export const PRODUCTION_APPROVAL_TTL_MS = 30 * 60_000;

export type ApprovalDecision =
  | { allowed: true; reason: string; approval?: ProductionApproval }
  | { allowed: false; reason: string; requiresApproval: true };

/**
 * Decides whether a run may proceed against a target.
 *
 * An approval names one base URL and expires. Both matter: a blanket "yes to
 * production" that never expires is indistinguishable from having no gate, and
 * an approval that carried across hosts would let a staging approval authorise
 * a production run.
 */
export function decideRun(input: {
  baseUrl: string;
  approvals: readonly ProductionApproval[];
  backendId: string;
  now: Date;
  /** Whether this actor may approve at all, from CASL. */
  canApprove: boolean;
}): ApprovalDecision {
  const assessment = classifyTarget(input.baseUrl);
  if (!assessment.requiresApproval) {
    return { allowed: true, reason: assessment.reason };
  }

  const approval = input.approvals.find(
    (entry) =>
      entry.backendId === input.backendId &&
      entry.baseUrl === input.baseUrl &&
      Date.parse(entry.expiresAt) > input.now.getTime()
  );
  if (approval) {
    return {
      allowed: true,
      reason: `Approved by ${approval.approvedBy} until ${approval.expiresAt}.`,
      approval,
    };
  }

  return {
    allowed: false,
    requiresApproval: true,
    reason: input.canApprove
      ? `${assessment.reason} Approve this target to continue.`
      : `${assessment.reason} An admin must approve this target.`,
  };
}

export function describeAssessments(
  targets: readonly { backendId: string; baseUrl: string }[]
): Array<{ backendId: string; baseUrl: string } & EnvironmentAssessment> {
  return [...targets]
    .sort((left, right) => compareCodeUnits(left.backendId, right.backendId))
    .map((target) => ({ ...target, ...classifyTarget(target.baseUrl) }));
}
