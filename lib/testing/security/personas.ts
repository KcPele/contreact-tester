import { compareCodeUnits } from "../deterministic-order";
import type { ApiTestCase, TestCaseRunResult } from "../types";

/**
 * The same suite, run as each identity.
 *
 * Most authorisation bugs are invisible to a single-identity suite: every test
 * passes as an admin, and nobody notices that a member could have called the
 * same endpoint. The only way to see it is to run the same request as somebody
 * who should be refused, and assert the refusal.
 *
 * A persona is an identity plus **what it should be allowed to do**. Without
 * that second half this would only collect status codes, and "the member got a
 * 200" is not a finding until somebody says it should have been a 403.
 */

export type PersonaExpectation = "allowed" | "denied";

export type Persona = {
  id: string;
  name: string;
  /**
   * Credential alias resolved from the environment, exactly like every other
   * credential. Absent means anonymous, which is a persona worth testing.
   */
  credentialAlias?: string;
  description?: string;
};

export type PersonaRule = {
  /** Test case this rule is about. */
  testCaseId: string;
  personaId: string;
  expectation: PersonaExpectation;
};

export type PersonaMatrix = {
  personas: Persona[];
  rules: PersonaRule[];
  /**
   * What an unlisted persona/case pair means. `denied` is the safe default: an
   * endpoint nobody thought about should be closed, not open.
   */
  defaultExpectation: PersonaExpectation;
};

/** Statuses that count as the API refusing, rather than as a bug. */
const REFUSAL_STATUSES = new Set([401, 403]);

export type PersonaObservation = {
  personaId: string;
  testCaseId: string;
  status?: number;
  /** Absent when the request never produced a response. */
  outcome?: PersonaExpectation;
};

export function observationFrom(
  personaId: string,
  result: TestCaseRunResult
): PersonaObservation {
  const status = result.response?.status;
  if (status === undefined) {
    return { personaId, testCaseId: result.testCaseId };
  }
  return {
    personaId,
    testCaseId: result.testCaseId,
    // A 404 is deliberately *not* a refusal. Hiding an object behind a 404 is a
    // legitimate pattern, but treating it as authorisation would also mark a
    // genuinely missing record as a passing access-control check.
    outcome: REFUSAL_STATUSES.has(status) ? "denied" : "allowed",
  };
}

export const PERSONA_FINDING_KINDS = [
  "unexpected-access",
  "unexpected-refusal",
  "unmeasured",
] as const;

export type PersonaFindingKind = (typeof PERSONA_FINDING_KINDS)[number];

export type PersonaFinding = {
  kind: PersonaFindingKind;
  personaId: string;
  personaName: string;
  testCaseId: string;
  testCaseName: string;
  expected: PersonaExpectation;
  observedStatus?: number;
  detail: string;
  /** Only broken access control is a security finding; the rest are hygiene. */
  severity: "high" | "medium" | "info";
};

export type PersonaMatrixReport = {
  schemaVersion: 1;
  findings: PersonaFinding[];
  /** Pairs actually exercised and compared. */
  checked: number;
  /** Pairs that produced no response, so nothing was proven either way. */
  unmeasured: number;
  personasRun: number;
};

export const PERSONA_FINDING_LABELS: Record<PersonaFindingKind, string> = {
  "unexpected-access": "Access that should have been refused",
  "unexpected-refusal": "Refusal that should have been allowed",
  unmeasured: "Nothing was measured",
};

export function evaluatePersonaMatrix(input: {
  matrix: PersonaMatrix;
  cases: readonly ApiTestCase[];
  observations: readonly PersonaObservation[];
}): PersonaMatrixReport {
  const caseNames = new Map(input.cases.map((entry) => [entry.id, entry.name]));
  const personaNames = new Map(input.matrix.personas.map((entry) => [entry.id, entry.name]));
  const ruleKey = (personaId: string, testCaseId: string) => `${personaId}::${testCaseId}`;
  const rules = new Map(
    input.matrix.rules.map((rule) => [ruleKey(rule.personaId, rule.testCaseId), rule.expectation])
  );

  const findings: PersonaFinding[] = [];
  let checked = 0;
  let unmeasured = 0;

  const ordered = [...input.observations].sort(
    (left, right) =>
      compareCodeUnits(left.personaId, right.personaId) ||
      compareCodeUnits(left.testCaseId, right.testCaseId)
  );

  for (const observation of ordered) {
    const expected =
      rules.get(ruleKey(observation.personaId, observation.testCaseId)) ??
      input.matrix.defaultExpectation;
    const personaName = personaNames.get(observation.personaId) ?? observation.personaId;
    const testCaseName = caseNames.get(observation.testCaseId) ?? observation.testCaseId;
    const base = {
      personaId: observation.personaId,
      personaName,
      testCaseId: observation.testCaseId,
      testCaseName,
      expected,
    };

    if (!observation.outcome) {
      unmeasured += 1;
      findings.push({
        ...base,
        kind: "unmeasured",
        detail: `${personaName} produced no response for "${testCaseName}", so the boundary was not tested.`,
        severity: "info",
      });
      continue;
    }

    checked += 1;
    if (observation.outcome === expected) continue;

    if (expected === "denied") {
      findings.push({
        ...base,
        kind: "unexpected-access",
        ...(observation.status !== undefined ? { observedStatus: observation.status } : {}),
        detail: `${personaName} received ${observation.status} for "${testCaseName}", which it should not be able to call.`,
        // The one finding here that is a vulnerability rather than a mistake.
        severity: "high",
      });
      continue;
    }

    findings.push({
      ...base,
      kind: "unexpected-refusal",
      ...(observation.status !== undefined ? { observedStatus: observation.status } : {}),
      detail: `${personaName} was refused "${testCaseName}" with ${observation.status}, but should be allowed.`,
      severity: "medium",
    });
  }

  return {
    schemaVersion: 1,
    findings,
    checked,
    unmeasured,
    personasRun: new Set(input.observations.map((entry) => entry.personaId)).size,
  };
}

/** True when any finding is a real access-control break. */
export function hasBrokenAccessControl(report: PersonaMatrixReport): boolean {
  return report.findings.some((finding) => finding.kind === "unexpected-access");
}
