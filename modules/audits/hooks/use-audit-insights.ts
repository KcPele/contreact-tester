"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import type { AUDIT_FRAMEWORKS, AuditInsightsOutput } from "@/lib/audit/ai/insights-schema";
import type { AuditReport } from "@/lib/audit/types";

export type AuditFramework = (typeof AUDIT_FRAMEWORKS)[number];

function guessFramework(report: AuditReport): AuditFramework {
  const facts = `${report.facts.framework ?? ""} ${report.facts.server ?? ""}`.toLowerCase();
  if (facts.includes("next")) return "nextjs";
  if (facts.includes("tanstack")) return "tanstack-start";
  if (facts.includes("express")) return "express";
  if (facts.includes("nginx")) return "nginx";
  return "generic";
}

/** Requests an AI summary, plan and fix snippets for one report. */
export function useAuditInsights(report: AuditReport) {
  const [framework, setFramework] = useState<AuditFramework>(() => guessFramework(report));
  const mutation = useMutation({
    mutationFn: async (): Promise<{ output: AuditInsightsOutput; model: string }> => {
      const response = await fetch("/api/ai/audit-insights", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          framework,
          report: {
            kind: report.kind,
            name: report.name.slice(0, 200),
            grade: report.grade,
            score: report.score,
            facts: Object.fromEntries(Object.entries(report.facts).map(([key, value]) => [key.slice(0, 60), value.slice(0, 300)])),
            findings: report.findings.slice(0, 80).map((finding) => ({
              id: finding.id,
              checkId: finding.checkId,
              title: finding.title.slice(0, 300),
              severity: finding.severity,
              confidence: finding.confidence,
              target: finding.target.slice(0, 400),
              detail: finding.detail.slice(0, 600),
              ...(finding.owasp ? { owasp: finding.owasp.slice(0, 120) } : {}),
              ...(finding.cwe ? { cwe: finding.cwe.slice(0, 30) } : {}),
            })),
          },
        }),
      });
      const body = (await response.json().catch(() => null)) as { ok: boolean; data?: { output: AuditInsightsOutput; model: string }; error?: string } | null;
      if (!response.ok || !body?.ok || !body.data) throw new Error(body?.error ?? "AI insights are unavailable.");
      return body.data;
    },
  });
  return { framework, setFramework, generate: () => mutation.mutate(), ...mutation };
}
