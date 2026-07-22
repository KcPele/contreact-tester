"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import type { ApiTestDataRow } from "@/lib/testing/types";

export function TestDataTableRows({
  columns,
  rows,
  onAdd,
  onUpdate,
  onToggle,
  onRemove,
}: {
  columns: string[];
  rows: ApiTestDataRow[];
  onAdd: () => void;
  onUpdate: (rowId: string, column: string, value: string) => void;
  onToggle: (rowId: string) => void;
  onRemove: (rowId: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{rows.filter((row) => row.enabled).length} of {rows.length} rows enabled</p>
        <Button type="button" variant="outline" size="sm" onClick={onAdd} disabled={columns.length === 0}>
          <Plus data-icon="inline-start" /> Add row
        </Button>
      </div>
      <ScrollArea className="max-h-72 rounded-md border">
        <div className="flex min-w-max flex-col gap-2 p-3">
          {rows.map((row, index) => (
            <div key={row.id} className="flex items-center gap-2">
              <Switch checked={row.enabled} onCheckedChange={() => onToggle(row.id)} aria-label={`Enable row ${index + 1}`} />
              {columns.map((column) => (
                <Input
                  key={column}
                  className="w-40"
                  aria-label={`${column}, row ${index + 1}`}
                  value={row.values[column] ?? ""}
                  onChange={(event) => onUpdate(row.id, column, event.target.value)}
                  placeholder={column}
                />
              ))}
              <Button type="button" variant="ghost" size="icon" onClick={() => onRemove(row.id)} aria-label={`Remove row ${index + 1}`}>
                <Trash2 />
              </Button>
            </div>
          ))}
          {rows.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">Add an inline row or import CSV data.</p>}
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </div>
  );
}
