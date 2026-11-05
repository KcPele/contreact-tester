import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { AUDIT_KINDS, type AuditReport } from "@/lib/audit/types";
import { safeJSONStorage } from "./safe-storage";

/**
 * Reports from on-demand scans, kept in this browser. Automation runs are
 * stored server-side and fetched separately.
 */

const MAX_REPORTS = 40;

export type FindingTriage = "open" | "accepted-risk" | "false-positive" | "fixed";

const reportSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string(),
    kind: z.enum(AUDIT_KINDS),
    subject: z.string(),
    findings: z.array(z.object({ id: z.string() }).passthrough()),
  })
  .passthrough();

type AuditReportsState = {
  reports: AuditReport[];
  /** finding id → triage decision, shared across reports of the same subject. */
  triage: Record<string, FindingTriage>;
  addReport: (report: AuditReport) => void;
  removeReport: (id: string) => void;
  setTriage: (findingId: string, value: FindingTriage) => void;
  clear: () => void;
};

export const useAuditReportsStore = create<AuditReportsState>()(
  persist(
    (set) => ({
      reports: [],
      triage: {},
      addReport: (report) =>
        set((state) => ({ reports: [report, ...state.reports.filter((entry) => entry.id !== report.id)].slice(0, MAX_REPORTS) })),
      removeReport: (id) => set((state) => ({ reports: state.reports.filter((entry) => entry.id !== id) })),
      setTriage: (findingId, value) =>
        set((state) => ({ triage: { ...state.triage, [findingId]: value } })),
      clear: () => set({ reports: [] }),
    }),
    {
      name: "ct-audit-reports",
      storage: safeJSONStorage(),
      partialize: ({ reports, triage }) => ({ reports, triage }),
      merge: (persisted, current) => {
        const stored = persisted as { reports?: unknown[]; triage?: Record<string, FindingTriage> } | undefined;
        const reports = (stored?.reports ?? [])
          .filter((entry) => reportSchema.safeParse(entry).success)
          .slice(0, MAX_REPORTS) as AuditReport[];
        return { ...current, reports, triage: stored?.triage ?? {} };
      },
    }
  )
);

/** The report scanned immediately before `report` for the same subject. */
export function previousReport(reports: readonly AuditReport[], report: AuditReport): AuditReport | undefined {
  return reports
    .filter((entry) => entry.subject === report.subject && entry.kind === report.kind && entry.startedAt < report.startedAt)
    .sort((left, right) => right.startedAt.localeCompare(left.startedAt))[0];
}
