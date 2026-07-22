"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  createReportArtifact,
  type ReportExportFormat,
} from "@/lib/testing/report-export";
import type { ApiTestRun } from "@/lib/testing/types";

const FORMATS: { format: ReportExportFormat; label: string }[] = [
  { format: "json", label: "JSON evidence" },
  { format: "junit", label: "JUnit XML" },
  { format: "html", label: "Readable HTML" },
];

function downloadReport(run: ApiTestRun, format: ReportExportFormat) {
  const artifact = createReportArtifact(run, format);
  const url = URL.createObjectURL(
    new Blob([artifact.content], { type: artifact.mimeType })
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = artifact.filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function TestReportExportMenu({ run }: { run: ApiTestRun }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          <Download data-icon="inline-start" /> Export
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {FORMATS.map(({ format, label }) => (
          <DropdownMenuItem key={format} onSelect={() => downloadReport(run, format)}>
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
