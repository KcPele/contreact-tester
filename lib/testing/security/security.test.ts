import { describe, expect, it } from "vitest";
import type { EndpointConfig } from "@/lib/endpoints/types";
import type { ApiTestRun, TestCaseRunResult } from "../types";
import { runApiSecurityChecks, type ApiSecurityCategory } from "./api-checks";
import {
  evaluatePersonaMatrix,
  hasBrokenAccessControl,
  observationFrom,
  type PersonaMatrix,
} from "./personas";
import {
  DEFAULT_SECURITY_GATE,
  evaluateSecurityGate,
  findingIdentity,
  ingestFindings,
  mergeFindings,
  triageFinding,
  type SecurityFinding,
} from "./finding-ingestion";

const at = "2026-08-01T00:00:00.000Z";

function endpoint(overrides: Partial<EndpointConfig> = {}): EndpointConfig {
  return {
    id: "endpoint-1",
    name: "Get post",
    method: "GET",
    url: "/posts/{id}",
    body: "",
    responseDefinitions: [{ status: "200", description: "ok" }],
    ...overrides,
  };
}

function result(overrides: Partial<TestCaseRunResult> = {}): TestCaseRunResult {
  return {
    id: "result-1",
    testCaseId: "case-1",
    endpointId: "endpoint-1",
    testCaseName: "get post",
    status: "passed",
    startedAt: at,
    completedAt: at,
    durationMs: 5,
    request: { method: "GET", url: "/posts/1", headers: {} },
    response: { status: 200, headers: {}, body: { id: 1 }, durationMs: 5 },
    assertionResults: [],
    ...overrides,
  };
}

function run(results: TestCaseRunResult[]): ApiTestRun {
  return {
    id: "run-1",
    backendId: "backend-1",
    name: "run",
    trigger: "manual",
    status: "passed",
    startedAt: at,
    total: results.length,
    passed: results.length,
    failed: 0,
    errors: 0,
    skipped: 0,
    results,
  };
}

function categories(
  report: ReturnType<typeof runApiSecurityChecks>
): ApiSecurityCategory[] {
  return report.findings.map((finding) => finding.category);
}

describe("API security checks read evidence, they do not probe", () => {
  it("says which categories it could not assess rather than reporting clean", () => {
    // An empty findings list from an API nobody exercised is not a clean bill
    // of health, and the report has to say so.
    const report = runApiSecurityChecks({ endpoints: [endpoint()], runs: [] });
    expect(report.notAssessed.map((entry) => entry.category)).toContain(
      "API2:authentication"
    );
    expect(report.assessed).toContain("API4:resource-consumption");
  });

  it("flags a sensitive property in a response body", () => {
    const report = runApiSecurityChecks({
      endpoints: [endpoint()],
      runs: [
        run([
          result({
            response: {
              status: 200,
              headers: {},
              body: { id: 1, user: { email: "a@b.c", password_hash: "x" } },
              durationMs: 5,
            },
          }),
        ]),
      ],
    });
    expect(categories(report)).toContain("API3:property-exposure");
    expect(report.counts.high).toBeGreaterThan(0);
  });

  it("flags an unauthenticated success against an endpoint that requires auth", () => {
    const report = runApiSecurityChecks({
      endpoints: [
        endpoint({
          parameterDefinitions: [
            { name: "authorization", location: "header", required: true },
          ],
        }),
      ],
      runs: [run([result()])],
    });
    expect(categories(report)).toContain("API2:authentication");
  });

  it("does not flag a request that carried credentials", () => {
    const report = runApiSecurityChecks({
      endpoints: [
        endpoint({
          parameterDefinitions: [
            { name: "authorization", location: "header", required: true },
          ],
        }),
      ],
      runs: [
        run([
          result({
            request: { method: "GET", url: "/posts/1", headers: { authorization: "Bearer x" } },
          }),
        ]),
      ],
    });
    expect(categories(report)).not.toContain("API2:authentication");
  });

  it("flags an unbounded page size but accepts a documented maximum", () => {
    const unbounded = runApiSecurityChecks({
      endpoints: [
        endpoint({
          url: "/posts",
          parameterDefinitions: [
            { name: "limit", location: "query", required: false, schema: { type: "integer" } },
          ],
        }),
      ],
      runs: [],
    });
    expect(categories(unbounded)).toContain("API4:resource-consumption");

    const bounded = runApiSecurityChecks({
      endpoints: [
        endpoint({
          url: "/posts",
          parameterDefinitions: [
            {
              name: "limit",
              location: "query",
              required: false,
              schema: { type: "integer", maximum: 100 },
            },
          ],
        }),
      ],
      runs: [],
    });
    expect(categories(bounded)).not.toContain("API4:resource-consumption");
  });

  it("flags CORS that allows any origin together with credentials", () => {
    const report = runApiSecurityChecks({
      endpoints: [endpoint()],
      runs: [
        run([
          result({
            response: {
              status: 200,
              headers: {
                "access-control-allow-origin": "*",
                "access-control-allow-credentials": "true",
              },
              body: null,
              durationMs: 5,
            },
          }),
        ]),
      ],
    });
    const cors = report.findings.find((finding) => finding.detail.includes("CORS"));
    expect(cors?.severity).toBe("high");
  });

  it("flags a URL-shaped parameter as a review prompt, not a vulnerability", () => {
    const report = runApiSecurityChecks({
      endpoints: [
        endpoint({
          parameterDefinitions: [{ name: "callback_url", location: "query", required: false }],
        }),
      ],
      runs: [],
    });
    const ssrf = report.findings.find((finding) => finding.category === "API7:ssrf");
    expect(ssrf?.remediation).toContain("not a confirmed vulnerability");
  });
});

describe("the persona matrix", () => {
  const matrix: PersonaMatrix = {
    personas: [
      { id: "admin", name: "Admin", credentialAlias: "ADMIN_TOKEN" },
      { id: "member", name: "Member", credentialAlias: "MEMBER_TOKEN" },
      { id: "anonymous", name: "Anonymous" },
    ],
    rules: [
      { testCaseId: "delete-user", personaId: "admin", expectation: "allowed" },
      { testCaseId: "delete-user", personaId: "member", expectation: "denied" },
    ],
    defaultExpectation: "denied",
  };

  const cases = [
    {
      id: "delete-user",
      endpointId: "endpoint-1",
      name: "delete a user",
      enabled: true,
      requestVariant: "default" as const,
      assertions: [],
      source: "manual" as const,
      createdAt: at,
      updatedAt: at,
    },
  ];

  it("reads a 401 or 403 as a refusal, but not a 404", () => {
    // Hiding an object behind 404 is legitimate, but counting it as a refusal
    // would also mark a genuinely missing record as a passing access check.
    expect(observationFrom("member", result({ response: { status: 403, headers: {}, body: null, durationMs: 1 } })).outcome).toBe("denied");
    expect(observationFrom("member", result({ response: { status: 404, headers: {}, body: null, durationMs: 1 } })).outcome).toBe("allowed");
  });

  it("reports access that should have been refused as high severity", () => {
    const report = evaluatePersonaMatrix({
      matrix,
      cases,
      observations: [
        { personaId: "member", testCaseId: "delete-user", status: 200, outcome: "allowed" },
      ],
    });
    expect(report.findings[0]).toMatchObject({ kind: "unexpected-access", severity: "high" });
    expect(hasBrokenAccessControl(report)).toBe(true);
  });

  it("reports an unexpected refusal as a mistake rather than a vulnerability", () => {
    const report = evaluatePersonaMatrix({
      matrix,
      cases,
      observations: [
        { personaId: "admin", testCaseId: "delete-user", status: 403, outcome: "denied" },
      ],
    });
    expect(report.findings[0]).toMatchObject({ kind: "unexpected-refusal", severity: "medium" });
    expect(hasBrokenAccessControl(report)).toBe(false);
  });

  it("defaults an unlisted pair to denied, so an unconsidered endpoint is closed", () => {
    const report = evaluatePersonaMatrix({
      matrix,
      cases,
      observations: [
        { personaId: "anonymous", testCaseId: "delete-user", status: 200, outcome: "allowed" },
      ],
    });
    expect(report.findings[0].kind).toBe("unexpected-access");
  });

  it("counts a pair with no response as unmeasured rather than as a pass", () => {
    const report = evaluatePersonaMatrix({
      matrix,
      cases,
      observations: [{ personaId: "member", testCaseId: "delete-user" }],
    });
    expect(report.unmeasured).toBe(1);
    expect(report.checked).toBe(0);
    expect(report.findings[0].kind).toBe("unmeasured");
  });

  it("stays silent when every expectation held", () => {
    const report = evaluatePersonaMatrix({
      matrix,
      cases,
      observations: [
        { personaId: "admin", testCaseId: "delete-user", status: 204, outcome: "allowed" },
        { personaId: "member", testCaseId: "delete-user", status: 403, outcome: "denied" },
      ],
    });
    expect(report.findings).toEqual([]);
    expect(report.checked).toBe(2);
  });
});

describe("ingesting scanner findings", () => {
  const slither = {
    success: true,
    results: {
      detectors: [
        {
          check: "reentrancy-eth",
          impact: "High",
          description: "Reentrancy in withdraw()",
          elements: [{ source_mapping: { filename_short: "Vault.sol", lines: [42] } }],
        },
      ],
    },
  };

  it("reads Slither JSON", () => {
    const outcome = ingestFindings({ document: slither, contractId: "c-1" });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.findings[0]).toMatchObject({
      source: "slither",
      ruleId: "reentrancy-eth",
      severity: "high",
      location: "Vault.sol:42",
    });
  });

  it("reads SARIF and attributes it to the reporting tool", () => {
    const outcome = ingestFindings({
      document: {
        version: "2.1.0",
        runs: [
          {
            tool: { driver: { name: "Halmos" } },
            results: [
              {
                ruleId: "assertion-violation",
                level: "error",
                message: { text: "Counterexample found" },
                locations: [{ physicalLocation: { artifactLocation: { uri: "Vault.sol" } } }],
              },
            ],
          },
        ],
      },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.findings[0]).toMatchObject({ source: "halmos", severity: "high" });
  });

  it("refuses an unrecognised document rather than importing nothing quietly", () => {
    // A silent empty import reads exactly like a clean scan.
    const outcome = ingestFindings({ document: { nonsense: true } });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toContain("Unrecognised format");
  });

  it("keys identity on rule and location, not on the message", () => {
    const first = findingIdentity({ source: "slither", ruleId: "r", location: "A.sol:1" });
    const second = findingIdentity({ source: "slither", ruleId: "r", location: "A.sol:1" });
    expect(first).toBe(second);
    expect(findingIdentity({ source: "slither", ruleId: "r", location: "A.sol:2" })).not.toBe(first);
  });
});

describe("finding lifecycle", () => {
  function finding(overrides: Partial<SecurityFinding> = {}): SecurityFinding {
    return {
      id: "finding-1",
      source: "slither",
      ruleId: "reentrancy-eth",
      severity: "high",
      title: "reentrancy-eth",
      description: "Reentrancy",
      firstSeenAt: at,
      lastSeenAt: at,
      status: "new",
      ...overrides,
    };
  }

  it("preserves triage across a rescan", () => {
    // A scanner re-reports everything every run; without this the gate is
    // permanently red and gets switched off.
    const merged = mergeFindings({
      existing: [finding({ status: "accepted-risk", justification: "guarded by a mutex" })],
      incoming: [{ ...finding(), status: undefined } as never],
      now: "2026-08-02T00:00:00.000Z",
    });
    expect(merged.findings[0].status).toBe("accepted-risk");
    expect(merged.findings[0].firstSeenAt).toBe(at);
    expect(merged.findings[0].lastSeenAt).toBe("2026-08-02T00:00:00.000Z");
  });

  it("marks a finding that stopped appearing as fixed rather than deleting it", () => {
    const merged = mergeFindings({
      existing: [finding({ status: "acknowledged" })],
      incoming: [],
      now: "2026-08-02T00:00:00.000Z",
    });
    expect(merged.findings[0].status).toBe("fixed");
    expect(merged.resolved).toBe(1);
  });

  it("treats a reappearing fixed finding as new again", () => {
    const merged = mergeFindings({
      existing: [finding({ status: "fixed" })],
      incoming: [finding()],
      now: "2026-08-02T00:00:00.000Z",
    });
    expect(merged.findings[0].status).toBe("new");
  });

  it("blocks a deploy on untriaged high findings and lists accepted ones anyway", () => {
    const blocked = evaluateSecurityGate({ findings: [finding()] });
    expect(blocked.blocked).toBe(true);

    const accepted = evaluateSecurityGate({
      findings: [finding({ status: "accepted-risk", justification: "reviewed" })],
    });
    expect(accepted.blocked).toBe(false);
    // A suppression that vanishes from the report is one nobody revisits.
    expect(accepted.accepted).toHaveLength(1);
  });

  it("ignores severities the policy does not block on", () => {
    expect(
      evaluateSecurityGate({
        findings: [finding({ severity: "low" })],
        policy: DEFAULT_SECURITY_GATE,
      }).blocked
    ).toBe(false);
  });

  it("refuses to accept a risk without a justification", () => {
    const refused = triageFinding(finding(), { status: "accepted-risk", triagedBy: "a@b.c" });
    expect(refused.ok).toBe(false);

    const allowed = triageFinding(finding(), {
      status: "accepted-risk",
      justification: "guarded by a mutex",
      triagedBy: "a@b.c",
    });
    expect(allowed.ok).toBe(true);
  });
});
