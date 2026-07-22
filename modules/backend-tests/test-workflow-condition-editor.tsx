"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldError, FieldSet, FieldLegend } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  type WorkflowCondition,
} from "@/lib/testing/workflow-conditions";
import { useTestWorkflowConditions } from "./test-workflow-condition-hook";

export function TestWorkflowConditionEditor({
  conditions,
  onChange,
}: {
  conditions: WorkflowCondition[];
  onChange: (conditions: WorkflowCondition[]) => void;
}) {
  const editor = useTestWorkflowConditions(conditions, onChange);

  return (
    <FieldSet className="rounded-md border p-3">
      <div className="flex items-center justify-between gap-3">
        <FieldLegend variant="label">Run conditions</FieldLegend>
        <Button type="button" variant="outline" size="sm" onClick={editor.add}>
          <Plus data-icon="inline-start" /> Add condition
        </Button>
      </div>
      {conditions.map((condition) => {
        const parsed = editor.validation(condition);
        const compares = condition.operator === "equals" || condition.operator === "not-equals";
        return (
          <div key={condition.id} className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
            <Select
              value={condition.source}
              onValueChange={(source: WorkflowCondition["source"]) => editor.setSource(condition.id, source)}
            >
              <SelectTrigger aria-label="Condition source"><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup>
                <SelectItem value="environment">Environment variable</SelectItem>
                <SelectItem value="data">Data variable</SelectItem>
                <SelectItem value="runtime">Runtime variable</SelectItem>
                <SelectItem value="status">Earlier response status</SelectItem>
              </SelectGroup></SelectContent>
            </Select>
            {condition.source !== "status" && (
              <Input aria-label="Condition variable name" value={condition.name ?? ""} onChange={(event) => editor.update(condition.id, { name: event.target.value })} placeholder="tenant" />
            )}
            <Select value={condition.operator} onValueChange={(operator: WorkflowCondition["operator"]) => editor.setOperator(condition.id, operator, condition.expected)}>
              <SelectTrigger aria-label="Condition operator"><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup>
                <SelectItem value="exists">Exists</SelectItem>
                <SelectItem value="not-exists">Does not exist</SelectItem>
                <SelectItem value="equals">Equals</SelectItem>
                <SelectItem value="not-equals">Does not equal</SelectItem>
              </SelectGroup></SelectContent>
            </Select>
            {compares && (
              <Input
                aria-label="Condition comparison value"
                type={condition.source === "status" ? "number" : "text"}
                value={condition.expected === undefined ? "" : String(condition.expected)}
                onChange={(event) => editor.setExpected(condition, event.target.value)}
              />
            )}
            <Button type="button" variant="ghost" size="sm" className="justify-self-end" onClick={() => editor.remove(condition.id)}>
              <Trash2 data-icon="inline-start" /> Remove
            </Button>
            {!parsed.success && <FieldError className="sm:col-span-2">{parsed.error.issues[0].message}</FieldError>}
          </div>
        );
      })}
    </FieldSet>
  );
}
