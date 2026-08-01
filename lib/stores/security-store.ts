import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import type { SecurityFinding } from "@/lib/testing/security/finding-ingestion";
import type { PersonaMatrix } from "@/lib/testing/security/personas";
import { safeJSONStorage } from "./safe-storage";

/**
 * Imported findings and the authorisation matrix, per backend.
 *
 * Triage state is the reason this persists at all. A scanner re-reports
 * everything on every run, so without somewhere to record "we looked at this
 * and it is fine", the gate is permanently red and gets switched off.
 */

const MAX_FINDINGS = 500;

const findingSchema = z.object({
  id: z.string(),
  source: z.enum(["slither", "echidna", "halmos", "sarif", "manual"]),
  ruleId: z.string(),
  severity: z.enum(["critical", "high", "medium", "low", "informational"]),
  title: z.string(),
  description: z.string(),
  location: z.string().optional(),
  contractId: z.string().optional(),
  firstSeenAt: z.string(),
  lastSeenAt: z.string(),
  status: z.enum(["new", "acknowledged", "accepted-risk", "fixed"]),
  justification: z.string().optional(),
  triagedBy: z.string().optional(),
});

const matrixSchema = z.object({
  personas: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        credentialAlias: z.string().optional(),
        description: z.string().optional(),
      })
    )
    .max(20),
  rules: z
    .array(
      z.object({
        testCaseId: z.string(),
        personaId: z.string(),
        expectation: z.enum(["allowed", "denied"]),
      })
    )
    .max(5_000),
  defaultExpectation: z.enum(["allowed", "denied"]),
});

type SecurityState = {
  findings: Record<string, SecurityFinding[]>;
  matrices: Record<string, PersonaMatrix>;
  saveFindings: (backendId: string, findings: SecurityFinding[]) => void;
  updateFinding: (backendId: string, finding: SecurityFinding) => void;
  saveMatrix: (backendId: string, matrix: PersonaMatrix) => void;
};

export const useSecurityStore = create<SecurityState>()(
  persist(
    (set) => ({
      findings: {},
      matrices: {},

      saveFindings: (backendId, findings) =>
        set((state) => ({
          findings: { ...state.findings, [backendId]: findings.slice(0, MAX_FINDINGS) },
        })),

      updateFinding: (backendId, finding) =>
        set((state) => ({
          findings: {
            ...state.findings,
            [backendId]: (state.findings[backendId] ?? []).map((entry) =>
              entry.id === finding.id ? finding : entry
            ),
          },
        })),

      saveMatrix: (backendId, matrix) =>
        set((state) => ({ matrices: { ...state.matrices, [backendId]: matrix } })),
    }),
    {
      name: "ct-security",
      storage: safeJSONStorage(),
      partialize: ({ findings, matrices }) => ({ findings, matrices }),
      merge: (persisted, current) => {
        const stored = persisted as
          | { findings?: Record<string, unknown>; matrices?: Record<string, unknown> }
          | undefined;
        const findings: Record<string, SecurityFinding[]> = {};
        for (const [backendId, value] of Object.entries(stored?.findings ?? {})) {
          findings[backendId] = z
            .array(findingSchema)
            .max(MAX_FINDINGS)
            .catch([])
            .parse(value) as SecurityFinding[];
        }
        const matrices: Record<string, PersonaMatrix> = {};
        for (const [backendId, value] of Object.entries(stored?.matrices ?? {})) {
          const parsed = matrixSchema.safeParse(value);
          if (parsed.success) matrices[backendId] = parsed.data;
        }
        return { ...current, findings, matrices };
      },
    }
  )
);
