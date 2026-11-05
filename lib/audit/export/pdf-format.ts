import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { AUDIT_SEVERITIES, type AuditReport } from "../types";
import { FALLBACK_PALETTE, type ReportPalette } from "./palette";

function rgb(color: string): [number, number, number] {
  const hex = color.replace("#", "");
  const full = hex.length === 3 ? hex.split("").map((part) => part + part).join("") : hex.slice(0, 6);
  const value = Number.parseInt(full, 16);
  return Number.isNaN(value) ? [60, 60, 60] : [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** A paginated PDF report. Palette entries must be hex (see readThemePalette). */
export function toPdf(report: AuditReport, palette: ReportPalette = FALLBACK_PALETTE): Blob {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 40;
  doc.setTextColor(...rgb(palette.ink));
  doc.setFontSize(20);
  doc.text(`Security audit — ${report.name}`, margin, 56);
  doc.setFontSize(10);
  doc.setTextColor(...rgb(palette.muted));
  doc.text(doc.splitTextToSize(`${report.subject} · ${report.startedAt} · ${report.targets} target(s) · ${report.requestsSent} request(s)`, 515), margin, 74);

  doc.setFontSize(40);
  doc.setTextColor(...rgb(palette.accent));
  doc.text(report.grade, margin, 128);
  doc.setFontSize(11);
  doc.setTextColor(...rgb(palette.ink));
  doc.text(`Score ${report.score}/100`, margin + 44, 120);
  doc.text(AUDIT_SEVERITIES.map((level) => `${level}: ${report.counts[level]}`).join("   "), margin + 44, 136);

  autoTable(doc, {
    startY: 160,
    head: [["Check", "Status", "Findings"]],
    body: report.checks.map((check) => [check.label, check.status, String(check.findings)]),
    headStyles: { fillColor: rgb(palette.ink) },
    styles: { fontSize: 9 },
    margin: { left: margin, right: margin },
  });

  autoTable(doc, {
    startY: ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 160) + 20,
    head: [["Severity", "Finding", "Target", "Fix"]],
    body: report.findings.map((finding) => [
      finding.severity.toUpperCase(),
      `${finding.title}\n${finding.detail}${finding.owasp ? `\n${finding.owasp}` : ""}`,
      finding.target,
      finding.remediation,
    ]),
    headStyles: { fillColor: rgb(palette.ink) },
    styles: { fontSize: 8, cellPadding: 4, overflow: "linebreak" },
    columnStyles: { 0: { cellWidth: 60 }, 2: { cellWidth: 130 } },
    didParseCell: (data) => {
      if (data.section !== "body" || data.column.index !== 0) return;
      const finding = report.findings[data.row.index];
      if (!finding) return;
      data.cell.styles.textColor = rgb(palette[finding.severity]);
      data.cell.styles.fontStyle = "bold";
    },
    margin: { left: margin, right: margin },
  });

  return doc.output("blob");
}
