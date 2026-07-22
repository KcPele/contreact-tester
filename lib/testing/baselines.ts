import { immutableSnapshot } from "./snapshots";
import type { ApiTestRun } from "./types";

export type BaselineApprovalSource = "manual" | "ci" | "release";

export type RunBaselineApproval = {
  baselineId: string;
  approvedBy: string;
  approvedAt: string;
  source: BaselineApprovalSource;
  reason?: string;
  supersedesBaselineId?: string;
};

export type ApprovedRunBaseline = {
  schemaVersion: 1;
  id: string;
  backendId: string;
  runId: string;
  approvedAt: string;
  approval: Omit<RunBaselineApproval, "baselineId" | "approvedAt">;
  snapshot: ApiTestRun;
};

export function approveRunBaseline(
  run: ApiTestRun,
  approval: RunBaselineApproval
): ApprovedRunBaseline {
  return immutableSnapshot({
    schemaVersion: 1 as const,
    id: approval.baselineId,
    backendId: run.backendId,
    runId: run.id,
    approvedAt: approval.approvedAt,
    approval: {
      approvedBy: approval.approvedBy,
      source: approval.source,
      ...(approval.reason ? { reason: approval.reason } : {}),
      ...(approval.supersedesBaselineId
        ? { supersedesBaselineId: approval.supersedesBaselineId }
        : {}),
    },
    snapshot: run,
  });
}
