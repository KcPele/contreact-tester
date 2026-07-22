"use client";

import { Copy, Download, Pencil, Plus, TableProperties, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { TestDataTableEditorDialog } from "./test-data-table-editor-dialog";
import { useTestDataTableManager } from "./test-data-table-manager-hook";

export function TestDataTableManager({ backendId }: { backendId: string }) {
  const manager = useTestDataTableManager(backendId);

  return (
    <section className="flex flex-col gap-4" aria-labelledby="data-tables-heading">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h2 id="data-tables-heading" className="text-xl font-semibold">Data tables</h2>
          <p className="text-sm text-muted-foreground">Preview, enable, and export parameterized iteration rows.</p>
        </div>
        <Button type="button" onClick={() => manager.openEditor(null)}><Plus data-icon="inline-start" /> Add data table</Button>
      </div>

      {manager.tables.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon"><TableProperties /></EmptyMedia>
            <EmptyTitle>No data tables yet</EmptyTitle>
            <EmptyDescription>Create inline rows or import CSV scenarios for this backend.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {manager.tables.map((table) => {
            const enabled = table.rows.filter((row) => row.enabled).length;
            return (
              <Card key={table.id}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <CardTitle className="truncate">{table.name}</CardTitle>
                      <CardDescription>{table.columns.length} columns · {table.rows.length} rows</CardDescription>
                    </div>
                    <Badge variant="secondary">{enabled} enabled</Badge>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-1.5">
                  {table.columns.slice(0, 6).map((column) => <Badge key={column} variant="outline">{column}</Badge>)}
                  {table.columns.length > 6 && <Badge variant="outline">+{table.columns.length - 6}</Badge>}
                </CardContent>
                <CardFooter className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => manager.openEditor(table)}><Pencil data-icon="inline-start" /> Edit</Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => manager.downloadCsv(table)}><Download data-icon="inline-start" /> CSV</Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => manager.duplicate(table.id)} aria-label={`Duplicate ${table.name}`}><Copy /></Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => manager.remove(table.id)} aria-label={`Delete ${table.name}`}><Trash2 /></Button>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      {manager.editorOpen && (
        <TestDataTableEditorDialog backendId={backendId} table={manager.editing} open onOpenChange={manager.setEditorOpen} />
      )}
    </section>
  );
}
