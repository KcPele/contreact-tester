"use client";

import { useRef, useState } from "react";
import { FileWarning, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type {
  FindingStatus,
  SecurityFinding,
  SecurityGateDecision,
} from "@/lib/testing/security/finding-ingestion";

/**
 * Findings imported from tools that read source or bytecode.
 *
 * The lifecycle is the point. A scanner re-reports everything every run, so its
 * raw output cannot gate anything — the same findings appear forever and the
 * gate is either always red or switched off. Triage is what turns a stream into
 * a decision, and an accepted risk stays listed so the choice keeps being seen.
 */

const STATUS_STYLES: Record<FindingStatus, string> = {
  new: "bg-destructive/10 text-destructive",
  acknowledged: "bg-muted text-muted-foreground",
  "accepted-risk": "border-success/40 bg-success/10 text-success",
  fixed: "bg-muted text-muted-foreground",
};

export function FindingsPanel({
  findings,
  gate,
  error,
  onImport,
  onTriage,
}: {
  findings: readonly SecurityFinding[];
  gate: SecurityGateDecision;
  error?: string;
  onImport: (file: File) => void;
  onTriage: (finding: SecurityFinding, status: FindingStatus, justification?: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [justifying, setJustifying] = useState<string | undefined>(undefined);
  const [justification, setJustification] = useState("");

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <FileWarning className="size-4" /> Imported findings
          </span>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json,.sarif"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onImport(file);
              event.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileRef.current?.click()}
          >
            <Upload data-icon="inline-start" /> Import a scan
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Slither JSON or SARIF from Echidna or Halmos. Import only — real analysis needs the
          contract source, which is outside this tool&apos;s ABI-only scope.
        </p>

        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        <div
          className={`rounded-lg border p-3 ${
            gate.blocked ? "border-destructive/40 bg-destructive/5" : ""
          }`}
        >
          <p className="text-sm font-medium">
            {gate.blocked ? "Deploy blocked" : "Nothing blocking"}
          </p>
          <p className="text-xs text-muted-foreground">{gate.reason}</p>
        </div>

        {findings.length === 0 ? (
          <p className="text-sm text-muted-foreground">No scan has been imported.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {findings.slice(0, 50).map((finding) => (
              <li key={finding.id} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className={STATUS_STYLES[finding.status]}>{finding.status}</Badge>
                      <Badge variant="outline">{finding.severity}</Badge>
                      <span className="truncate text-sm font-medium">{finding.title}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{finding.description}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {finding.source}
                      {finding.location ? ` · ${finding.location}` : ""}
                      {finding.justification ? ` · accepted: ${finding.justification}` : ""}
                    </p>
                  </div>
                  {finding.status !== "fixed" ? (
                    <div className="flex flex-wrap gap-1">
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => onTriage(finding, "acknowledged")}
                      >
                        Acknowledge
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => {
                          setJustifying(finding.id);
                          setJustification("");
                        }}
                      >
                        Accept risk
                      </Button>
                    </div>
                  ) : null}
                </div>

                {justifying === finding.id ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Input
                      value={justification}
                      onChange={(event) => setJustification(event.target.value)}
                      placeholder="Why is this acceptable?"
                      aria-label="Justification"
                      className="min-w-0 flex-1"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={justification.trim().length === 0}
                      onClick={() => {
                        onTriage(finding, "accepted-risk", justification.trim());
                        setJustifying(undefined);
                      }}
                    >
                      Accept
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
