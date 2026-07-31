"use client";

import { Copy, FileJson, Pencil, Play, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import type { ApiTestWorkflowDefinition } from "@/lib/testing/workflow-definitions";

export function TestWorkflowCard({
  workflow,
  environmentName,
  dataTableName,
  onEdit,
  onDuplicate,
  onExportArazzo,
  onDelete,
  onToggle,
  onRun,
  isRunning,
}: {
  workflow: ApiTestWorkflowDefinition;
  environmentName?: string;
  dataTableName?: string;
  onEdit: () => void;
  onDuplicate: () => void;
  onExportArazzo?: () => void;
  onDelete: () => void;
  onToggle: (enabled: boolean) => void;
  onRun: () => void;
  isRunning: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="truncate">{workflow.name}</CardTitle>
            <CardDescription>{workflow.steps.length} ordered steps</CardDescription>
          </div>
          <Switch checked={workflow.enabled} onCheckedChange={onToggle} aria-label={`Enable ${workflow.name}`} />
        </div>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {(["setup", "test", "teardown"] as const).map((phase) => (
          <Badge key={phase} variant="secondary">
            {phase}: {workflow.steps.filter((step) => step.phase === phase).length}
          </Badge>
        ))}
        {environmentName && <Badge variant="outline">{environmentName}</Badge>}
        {dataTableName && <Badge variant="outline">{dataTableName}</Badge>}
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={!workflow.enabled || workflow.steps.length === 0 || isRunning} onClick={onRun}><Play data-icon="inline-start" /> Run</Button>
        <Button type="button" variant="outline" size="sm" onClick={onEdit}><Pencil data-icon="inline-start" /> Edit</Button>
        <Button type="button" variant="outline" size="sm" onClick={onDuplicate}><Copy data-icon="inline-start" /> Duplicate</Button>
        {onExportArazzo ? (
          <Button type="button" variant="ghost" size="sm" onClick={onExportArazzo}>
            <FileJson data-icon="inline-start" /> Arazzo
          </Button>
        ) : null}
        <Button type="button" variant="ghost" size="sm" onClick={onDelete}><Trash2 data-icon="inline-start" /> Delete</Button>
      </CardFooter>
    </Card>
  );
}
