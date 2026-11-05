"use client";

import { useState } from "react";
import { toast } from "sonner";
import { EXPORT_FORMATS, exportFileName, renderTextExport, type ExportFormat } from "@/lib/audit/export";
import { readThemePalette } from "@/lib/audit/export/theme-palette";
import type { AuditReport } from "@/lib/audit/types";

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/** Downloads a report in any supported format, themed from globals.css. */
export function useReportExport(report: AuditReport) {
  const [busy, setBusy] = useState<ExportFormat | null>(null);

  async function exportAs(format: ExportFormat) {
    const meta = EXPORT_FORMATS.find((entry) => entry.id === format)!;
    setBusy(format);
    try {
      const palette = readThemePalette();
      if (format === "pdf") {
        const { toPdf } = await import("@/lib/audit/export/pdf-format");
        download(toPdf(report, palette), exportFileName(report, meta.extension));
      } else {
        download(new Blob([renderTextExport(format, report, palette)], { type: meta.mime }), exportFileName(report, meta.extension));
      }
      toast.success(`Exported ${meta.label}`);
    } catch {
      toast.error(`Could not export ${meta.label}`);
    } finally {
      setBusy(null);
    }
  }

  async function copyMarkdown() {
    await navigator.clipboard.writeText(renderTextExport("markdown", report));
    toast.success("Markdown copied — paste it into a PR or issue");
  }

  return { formats: EXPORT_FORMATS, busy, exportAs, copyMarkdown };
}
