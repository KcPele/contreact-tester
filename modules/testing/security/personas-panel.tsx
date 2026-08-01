"use client";

import { Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  PERSONA_FINDING_LABELS,
  type PersonaMatrix,
  type PersonaMatrixReport,
} from "@/lib/testing/security/personas";

/**
 * The same suite, run as each identity.
 *
 * Most authorisation bugs are invisible to a single-identity suite: everything
 * passes as an admin, and nobody notices a member could have called it. Only
 * `unexpected-access` is a vulnerability — the rest are mistakes in the matrix
 * or in the run, and are labelled as such.
 */
export function PersonasPanel({
  matrix,
  report,
}: {
  matrix: PersonaMatrix;
  report: PersonaMatrixReport;
}) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="size-4" /> Authorisation matrix
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {matrix.personas.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No persona is defined. Add one per identity you want to test — including anonymous —
            and run the suite once as each, naming the run after the persona.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {report.checked} pair(s) compared across {report.personasRun} persona(s).
              {report.unmeasured > 0
                ? ` ${report.unmeasured} produced no response, so nothing was proven either way.`
                : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              {matrix.personas.map((persona) => (
                <Badge key={persona.id} variant="outline">
                  {persona.name}
                  {persona.credentialAlias ? "" : " (anonymous)"}
                </Badge>
              ))}
            </div>
          </>
        )}

        {report.findings.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {report.checked === 0
              ? "Nothing has been measured yet."
              : "Every expectation held."}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {report.findings.slice(0, 40).map((finding, index) => (
              <li
                key={`${finding.personaId}-${finding.testCaseId}-${index}`}
                className="rounded-lg border p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={finding.severity === "high" ? "destructive" : "outline"}
                  >
                    {PERSONA_FINDING_LABELS[finding.kind]}
                  </Badge>
                  <span className="text-sm font-medium">{finding.personaName}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{finding.detail}</p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
