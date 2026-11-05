"use client";

import { useMemo } from "react";
import { useAuditReportsStore } from "@/lib/stores/audit-reports-store";
import { ReportList } from "../shared/report-list";
import { FrontendAuditForm } from "./frontend-audit-form";
import { FrontendChecksInfo } from "./frontend-checks-info";

export function FrontendAuditView() {
  const all = useAuditReportsStore((state) => state.reports);
  const reports = useMemo(() => all.filter((report) => report.kind === "frontend"), [all]);
  return (
    <div className="flex flex-col gap-6">
      <FrontendAuditForm />
      <FrontendChecksInfo />
      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-xl font-semibold">Recent site audits</h2>
        <ReportList reports={reports.slice(0, 10)} emptyText="Audit a site URL above." />
      </section>
    </div>
  );
}
