import type { AuditReport } from "../types";
import { toHtml } from "./html-format";
import type { ReportPalette } from "./palette";
import { toCsv, toJson, toJunit, toMarkdown, toSarif } from "./text-formats";

export const EXPORT_FORMATS = [
  { id: "pdf", label: "PDF report", extension: "pdf", mime: "application/pdf" },
  { id: "html", label: "HTML report", extension: "html", mime: "text/html" },
  { id: "markdown", label: "Markdown", extension: "md", mime: "text/markdown" },
  { id: "csv", label: "CSV (spreadsheet)", extension: "csv", mime: "text/csv" },
  { id: "json", label: "JSON", extension: "json", mime: "application/json" },
  { id: "sarif", label: "SARIF (GitHub code scanning)", extension: "sarif", mime: "application/sarif+json" },
  { id: "junit", label: "JUnit XML (CI)", extension: "xml", mime: "application/xml" },
] as const;

export type ExportFormat = (typeof EXPORT_FORMATS)[number]["id"];

/** Text exports. PDF is produced separately because it needs jsPDF (client). */
export function renderTextExport(format: Exclude<ExportFormat, "pdf">, report: AuditReport, palette?: ReportPalette): string {
  switch (format) {
    case "html":
      return toHtml(report, palette);
    case "markdown":
      return toMarkdown(report);
    case "csv":
      return toCsv(report);
    case "json":
      return toJson(report);
    case "sarif":
      return toSarif(report);
    case "junit":
      return toJunit(report);
  }
}

export function exportFileName(report: AuditReport, extension: string): string {
  const slug = report.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "audit";
  return `${slug}-${report.startedAt.slice(0, 10)}.${extension}`;
}
