"use client";

import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ApiTestDataTable } from "@/lib/testing/types";
import { useTestDataTableEditor } from "./test-data-table-editor-hook";
import { TestDataTableRows } from "./test-data-table-rows";

export function TestDataTableEditorDialog({
  backendId,
  table,
  open,
  onOpenChange,
}: {
  backendId: string;
  table: ApiTestDataTable | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const editor = useTestDataTableEditor(backendId, table, () => onOpenChange(false));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{table ? "Edit data table" : "Add data table"}</DialogTitle>
          <DialogDescription>Each enabled row becomes one deterministic parameterized iteration.</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field data-invalid={editor.errors.length > 0}>
            <FieldLabel htmlFor="data-table-name">Name</FieldLabel>
            <Input id="data-table-name" value={editor.name} onChange={(event) => editor.setName(event.target.value)} aria-invalid={editor.errors.length > 0} placeholder="User scenarios" />
            <FieldError errors={editor.errors.map((message) => ({ message }))} />
          </Field>
          <Field>
            <FieldLabel htmlFor="data-table-columns">Columns</FieldLabel>
            <Input id="data-table-columns" value={editor.columnsText} onChange={(event) => editor.setColumnsText(event.target.value)} placeholder="userId, role, expectedStatus" />
            <FieldDescription>Comma-separated identifiers referenced as {"{{data.column}}"}.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="data-table-csv">Import CSV</FieldLabel>
            <Textarea id="data-table-csv" value={editor.csv} onChange={(event) => editor.setCsv(event.target.value)} placeholder={'userId,role\n42,admin'} rows={4} />
            <Button type="button" variant="outline" size="sm" className="self-start" onClick={editor.importCsv} disabled={!editor.csv.trim()}>
              <Upload data-icon="inline-start" /> Import preview
            </Button>
          </Field>
          <TestDataTableRows columns={editor.columns} rows={editor.rows} onAdd={editor.addRow} onUpdate={editor.updateCell} onToggle={editor.toggleRow} onRemove={editor.removeRow} />
        </FieldGroup>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="button" onClick={editor.save}>Save data table</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
