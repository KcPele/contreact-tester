import { describe, expect, it } from "vitest";
import { AiGatewayError } from "@/lib/ai/errors";
import { convertAiTestDrafts, deriveDraftEvidence } from "./draft-adapter";

function proposedCase(name: string, safety = "read-only") {
  return {
    title: name,
    purpose: `Purpose for ${name}`,
    risk: "low",
    safety,
    coverageLabels: ["happy-path"],
    requestVariant: "default",
    assertions: [
      {
        kind: "status-equals",
        label: "Returns 200",
        path: null,
        expected: 200,
      },
      {
        kind: "body-path-type",
        label: "id is a string",
        path: "id",
        expected: "string",
      },
      {
        kind: "response-time-under",
        label: "Fast response",
        path: null,
        expected: 2_000,
      },
    ],
    preconditions: [],
    cleanupNeeds: [],
    rationale: "Documented response evidence.",
    evidenceReferences: ["response:200"],
    assumptions: [],
  };
}

const EVIDENCE = {
  statusCodes: [200],
  bodyPathsByStatus: { "200": ["id"] },
  references: ["operation", "response:200", "response:200:body-path:id"],
  hasAuthentication: false,
  hasRequiredInputs: false,
  hasTypedInputs: false,
};

const GENERATOR = {
  promptName: "api-test-draft-generation",
  generatorName: "contract-tester-ai-draft-adapter",
  generatorVersion: "1.0.0",
};

describe("convertAiTestDrafts", () => {
  it("creates stable draft-only ApiTestCase wrappers with deterministic limits", () => {
    const input = {
      cases: [proposedCase("Happy path"), proposedCase("Second case")],
      coverageNotes: ["Success response covered."],
      warnings: [],
    };

    const first = convertAiTestDrafts(input, {
      endpointId: "endpoint-1",
      maxCases: 1,
      maxAssertionsPerCase: 2,
      promptVersion: "1.0.0",
      ...GENERATOR,
      timestamp: "2026-07-22T12:00:00.000Z",
      evidence: EVIDENCE,
    });
    const second = convertAiTestDrafts(input, {
      endpointId: "endpoint-1",
      maxCases: 1,
      maxAssertionsPerCase: 2,
      promptVersion: "1.0.0",
      ...GENERATOR,
      timestamp: "2026-07-22T12:00:00.000Z",
      evidence: EVIDENCE,
    });

    expect(first).toEqual(second);
    expect(first.drafts).toHaveLength(1);
    expect(first.drafts[0]).toMatchObject({
      draftId: expect.stringMatching(/^ai-draft-/),
      safety: "read-only",
      generator: {
        name: "contract-tester-ai-draft-adapter",
        version: "1.0.0",
        promptName: "api-test-draft-generation",
        promptVersion: "1.0.0",
      },
      testCase: {
        endpointId: "endpoint-1",
        name: "Happy path",
        enabled: false,
        source: "generated",
        requestVariant: "default",
        assertions: [
          { kind: "status-equals", expected: 200, enabled: true },
          { kind: "body-path-type", path: "id", expected: "string", enabled: true },
        ],
        createdAt: "2026-07-22T12:00:00.000Z",
        updatedAt: "2026-07-22T12:00:00.000Z",
      },
    });
    expect(first.warnings).toEqual(expect.arrayContaining([
      expect.stringMatching(/case limit/i),
      expect.stringMatching(/assertion limit/i),
    ]));
  });

  it("omits prohibited safety classes from executable-shaped drafts", () => {
    const result = convertAiTestDrafts(
      {
        cases: [proposedCase("Security scan", "security")],
        coverageNotes: [],
        warnings: [],
      },
      {
        endpointId: "endpoint-1",
        maxCases: 5,
        maxAssertionsPerCase: 5,
        promptVersion: "1.0.0",
        ...GENERATOR,
        timestamp: "2026-07-22T12:00:00.000Z",
        evidence: EVIDENCE,
      }
    );

    expect(result.drafts).toEqual([]);
    expect(result.warnings).toContain(
      "A security proposal was omitted because that safety class is not supported."
    );
  });

  it("keeps grounded drafts when another AI proposal is not supported by the endpoint", () => {
    const unsupported = proposedCase("Unsupported auth variant");
    unsupported.requestVariant = "without-auth";
    unsupported.evidenceReferences = ["authentication"];

    const result = convertAiTestDrafts(
      {
        cases: [proposedCase("Happy path"), unsupported],
        coverageNotes: [],
        warnings: [],
      },
      {
        endpointId: "endpoint-1",
        maxCases: 5,
        maxAssertionsPerCase: 5,
        promptVersion: "1.0.0",
        ...GENERATOR,
        timestamp: "2026-07-22T12:00:00.000Z",
        evidence: EVIDENCE,
      }
    );

    expect(result.drafts).toHaveLength(1);
    expect(result.drafts[0]?.testCase.name).toBe("Happy path");
    expect(result.warnings).toEqual(expect.arrayContaining([
      expect.stringMatching(/unsupported auth variant.*omitted/i),
    ]));
  });

  it("rejects assertions that cannot map safely to the deterministic domain", () => {
    const invalid = proposedCase("Invalid");
    invalid.assertions[0].expected = "200" as never;

    expect(() =>
      convertAiTestDrafts(
        { cases: [invalid], coverageNotes: [], warnings: [] },
        {
          endpointId: "endpoint-1",
          maxCases: 5,
          maxAssertionsPerCase: 5,
          promptVersion: "1.0.0",
          ...GENERATOR,
          timestamp: "2026-07-22T12:00:00.000Z",
          evidence: EVIDENCE,
        }
      )
    ).toThrow(AiGatewayError);

    const inventedPath = proposedCase("Invented path");
    inventedPath.assertions[1].path = "undocumented.secret";
    expect(() =>
      convertAiTestDrafts(
        { cases: [inventedPath], coverageNotes: [], warnings: [] },
        {
          endpointId: "endpoint-1",
          maxCases: 5,
          maxAssertionsPerCase: 5,
          promptVersion: "1.0.0",
          ...GENERATOR,
          timestamp: "2026-07-22T12:00:00.000Z",
          evidence: EVIDENCE,
        }
      )
    ).toThrow(AiGatewayError);

    const mismatchedResponse = proposedCase("Mismatched response evidence");
    mismatchedResponse.assertions[0].expected = 404;
    mismatchedResponse.evidenceReferences = ["response:404"];
    expect(() =>
      convertAiTestDrafts(
        { cases: [mismatchedResponse], coverageNotes: [], warnings: [] },
        {
          endpointId: "endpoint-1",
          maxCases: 5,
          maxAssertionsPerCase: 5,
          promptVersion: "1.0.0",
          ...GENERATOR,
          timestamp: "2026-07-22T12:00:00.000Z",
          evidence: {
            ...EVIDENCE,
            statusCodes: [200, 404],
            bodyPathsByStatus: { "200": ["id"], "404": ["error"] },
            references: ["operation", "response:200", "response:404"],
          },
        }
      )
    ).toThrow(AiGatewayError);

    const leakedCredential = proposedCase("Leaked credential");
    leakedCredential.rationale = "Observed Basic QWxhZGRpbjpvcGVuIHNlc2FtZQ==";
    expect(() =>
      convertAiTestDrafts(
        { cases: [leakedCredential], coverageNotes: [], warnings: [] },
        {
          endpointId: "endpoint-1",
          maxCases: 5,
          maxAssertionsPerCase: 5,
          promptVersion: "1.0.0",
          ...GENERATOR,
          timestamp: "2026-07-22T12:00:00.000Z",
          evidence: EVIDENCE,
        }
      )
    ).toThrow(AiGatewayError);

    const unsupportedVariant = proposedCase("Unsupported auth variant");
    unsupportedVariant.requestVariant = "without-auth";
    unsupportedVariant.evidenceReferences = ["authentication"];
    expect(() =>
      convertAiTestDrafts(
        { cases: [unsupportedVariant], coverageNotes: [], warnings: [] },
        {
          endpointId: "endpoint-1",
          maxCases: 5,
          maxAssertionsPerCase: 5,
          promptVersion: "1.0.0",
          ...GENERATOR,
          timestamp: "2026-07-22T12:00:00.000Z",
          evidence: EVIDENCE,
        }
      )
    ).toThrow(AiGatewayError);
  });

  it("intersects retained status constraints and ignores dropped grounding", () => {
    const contradictory = proposedCase("Contradictory statuses");
    contradictory.assertions.splice(1, 0, {
      kind: "status-equals",
      label: "Returns 404",
      path: null,
      expected: 404,
    });
    const multiStatusEvidence = {
      ...EVIDENCE,
      statusCodes: [200, 404],
      bodyPathsByStatus: { "200": ["id"], "404": ["id"] },
      references: ["operation", "response:200", "response:404"],
    };
    expect(() =>
      convertAiTestDrafts(
        { cases: [contradictory], coverageNotes: [], warnings: [] },
        {
          endpointId: "endpoint-1",
          maxCases: 5,
          maxAssertionsPerCase: 5,
          promptVersion: "1.0.0",
          ...GENERATOR,
          timestamp: "2026-07-22T12:00:00.000Z",
          evidence: multiStatusEvidence,
        }
      )
    ).toThrow(AiGatewayError);

    const droppedStatus = proposedCase("Dropped status");
    droppedStatus.assertions = [
      droppedStatus.assertions[1],
      { kind: "status-equals", label: "Returns 404", path: null, expected: 404 },
    ];
    droppedStatus.evidenceReferences = ["response:404"];
    expect(() =>
      convertAiTestDrafts(
        { cases: [droppedStatus], coverageNotes: [], warnings: [] },
        {
          endpointId: "endpoint-1",
          maxCases: 5,
          maxAssertionsPerCase: 1,
          promptVersion: "1.0.0",
          ...GENERATOR,
          timestamp: "2026-07-22T12:00:00.000Z",
          evidence: multiStatusEvidence,
        }
      )
    ).toThrow(AiGatewayError);
  });

  it("recognizes required JSON request-body fields as missing-required evidence", () => {
    const evidence = deriveDraftEvidence({
      endpointId: "endpoint-1",
      method: "POST",
      path: "/users",
      summary: "Create user",
      description: "",
      tags: [],
      parameters: [],
      authentication: { present: false, hints: [] },
      requestBody: {
        contentType: "application/json",
        schema: {
          type: "object",
          properties: { email: { type: "string" } },
          required: ["email"],
        },
        example: null,
      },
      responses: [],
    });

    expect(evidence.hasRequiredInputs).toBe(true);
    expect(evidence.hasTypedInputs).toBe(true);
  });
});
