import { describe, expect, it } from "vitest";
import { AUDIT_INSIGHTS_JSON_SCHEMA, parseAuditInsights } from "./insights-schema";

describe("audit insights output", () => {
  it("drops citations of unknown findings", () => {
    const parsed = parseAuditInsights(
      {
        executiveSummary: "s",
        riskLevel: "high",
        topRisks: [{ findingId: "aaaaaaaa", why: "x" }, { findingId: "bbbbbbbb", why: "invented" }],
        plan: [{ title: "t", priority: "now", findingIds: ["bbbbbbbb"], steps: ["x"] }],
        fixes: [{ findingId: "aaaaaaaa", language: "ts", snippet: "app.use(helmet())", explanation: "e" }],
        warnings: [],
      },
      new Set(["aaaaaaaa"])
    );
    expect(parsed.topRisks).toHaveLength(1);
    expect(parsed.plan).toHaveLength(0);
    expect(parsed.fixes).toHaveLength(1);
  });
  it("exports a strict JSON schema", () => {
    expect(AUDIT_INSIGHTS_JSON_SCHEMA.additionalProperties).toBe(false);
  });
});
