"use client";

import { Copy, KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TestEnvironmentEditorDialog } from "./test-environment-editor-dialog";
import { useTestEnvironmentManager } from "./test-environment-manager-hook";

export function TestEnvironmentManager({ backendId }: { backendId: string }) {
  const manager = useTestEnvironmentManager(backendId);

  return (
    <section className="flex flex-col gap-4" aria-labelledby="environments-heading">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h2 id="environments-heading" className="text-xl font-semibold">Environments</h2>
          <p className="text-sm text-muted-foreground">Switch backend-scoped public variables and runtime secret references.</p>
        </div>
        <Button type="button" onClick={() => manager.openEditor(null)}>
          <Plus data-icon="inline-start" /> Add environment
        </Button>
      </div>

      {manager.environments.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon"><KeyRound /></EmptyMedia>
            <EmptyTitle>No environments yet</EmptyTitle>
            <EmptyDescription>Add Local, Staging, or Production variables for this backend.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <Select value={manager.activeId} onValueChange={manager.setActive}>
            <SelectTrigger className="w-full sm:max-w-sm" aria-label="Active test environment">
              <SelectValue placeholder="Choose active environment" />
            </SelectTrigger>
            <SelectContent><SelectGroup>
              {manager.environments.map((environment) => (
                <SelectItem key={environment.id} value={environment.id}>{environment.name}</SelectItem>
              ))}
            </SelectGroup></SelectContent>
          </Select>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {manager.environments.map((environment) => (
              <Card key={environment.id}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <CardTitle className="truncate">{environment.name}</CardTitle>
                      <CardDescription>{environment.variables.length} public · {environment.secretReferences.length} secret refs</CardDescription>
                    </div>
                    {environment.id === manager.activeId && <Badge>Active</Badge>}
                  </div>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground">
                  Use <code>{"{{env.name}}"}</code>, <code>{"{{data.column}}"}</code>, and <code>{"{{secret.name}}"}</code> in test values.
                </CardContent>
                <CardFooter className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => manager.openEditor(environment)}><Pencil data-icon="inline-start" /> Edit</Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => manager.duplicate(environment.id)}><Copy data-icon="inline-start" /> Duplicate</Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => manager.remove(environment.id)}><Trash2 data-icon="inline-start" /> Delete</Button>
                </CardFooter>
              </Card>
            ))}
          </div>
        </>
      )}

      {manager.editorOpen && (
        <TestEnvironmentEditorDialog
          backendId={backendId}
          environment={manager.editing}
          open
          onOpenChange={manager.setEditorOpen}
        />
      )}
    </section>
  );
}
