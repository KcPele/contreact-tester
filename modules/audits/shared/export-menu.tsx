"use client";

import { ClipboardCopy, Download, FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import type { AuditReport } from "@/lib/audit/types";
import { useReportExport } from "../hooks/use-report-export";

export function ExportMenu({ report }: { report: AuditReport }) {
  const { formats, busy, exportAs, copyMarkdown } = useReportExport(report);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          {busy ? <Spinner /> : <Download />} Export
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuLabel>Download report</DropdownMenuLabel>
        {formats.map((format) => (
          <DropdownMenuItem key={format.id} onSelect={() => void exportAs(format.id)}>
            <FileDown /> {format.label}
            <span className="ml-auto text-xs text-muted-foreground">.{format.extension}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void copyMarkdown()}>
          <ClipboardCopy /> Copy as Markdown
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
