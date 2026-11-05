import { z } from "zod";
import { AUDIT_KINDS, AUDIT_SEVERITIES } from "../types";

const text = z.string().trim().min(1).max(2_000);
const findingId = z.string().regex(/^[0-9a-f]{8}$/);

export const AUDIT_FRAMEWORKS = [
  "express", "nestjs", "fastify", "nextjs", "tanstack-start", "django", "fastapi", "rails", "spring", "laravel", "go", "nginx", "generic",
] as const;

export const auditInsightsOutputSchema = z.strictObject({
  executiveSummary: text,
  riskLevel: z.enum(["critical", "high", "moderate", "low"]),
  topRisks: z.array(z.strictObject({ findingId, why: text })).max(5),
  plan: z
    .array(
      z.strictObject({
        title: text,
        priority: z.enum(["now", "next", "later"]),
        findingIds: z.array(findingId).min(1).max(20),
        steps: z.array(text).min(1).max(8),
      })
    )
    .max(8),
  fixes: z
    .array(
      z.strictObject({
        findingId,
        language: z.string().min(1).max(30),
        snippet: z.string().min(1).max(3_000),
        explanation: text,
      })
    )
    .max(10),
  warnings: z.array(text).max(6),
});
export type AuditInsightsOutput = z.infer<typeof auditInsightsOutputSchema>;

export const AUDIT_INSIGHTS_JSON_SCHEMA = z.toJSONSchema(auditInsightsOutputSchema, { target: "draft-7" }) as Record<string, unknown>;

/** What the browser sends: a bounded projection of a report, never raw evidence. */
export const auditInsightsRequestSchema = z.strictObject({
  framework: z.enum(AUDIT_FRAMEWORKS),
  report: z.strictObject({
    kind: z.enum(AUDIT_KINDS),
    name: z.string().max(200),
    grade: z.enum(["A", "B", "C", "D", "F"]),
    score: z.number().int().min(0).max(100),
    facts: z.record(z.string().max(60), z.string().max(300)),
    findings: z
      .array(
        z.strictObject({
          id: findingId,
          checkId: z.string().max(60),
          title: z.string().max(300),
          severity: z.enum(AUDIT_SEVERITIES),
          confidence: z.enum(["confirmed", "likely", "review"]),
          target: z.string().max(400),
          detail: z.string().max(600),
          owasp: z.string().max(120).optional(),
          cwe: z.string().max(30).optional(),
        })
      )
      .max(80),
  }),
});
export type AuditInsightsRequest = z.infer<typeof auditInsightsRequestSchema>;

export function parseAuditInsights(value: unknown, knownIds: ReadonlySet<string>): AuditInsightsOutput {
  const output = auditInsightsOutputSchema.parse(value);
  // Drop anything that cites a finding the model invented.
  return {
    ...output,
    topRisks: output.topRisks.filter((risk) => knownIds.has(risk.findingId)),
    plan: output.plan
      .map((step) => ({ ...step, findingIds: step.findingIds.filter((id) => knownIds.has(id)) }))
      .filter((step) => step.findingIds.length > 0),
    fixes: output.fixes.filter((fix) => knownIds.has(fix.findingId)),
  };
}
