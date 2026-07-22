"use client";

import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import type { EndpointConfig } from "@/lib/endpoints/types";

export function TestSuiteEndpointSelection({
  endpoints,
  selectedIds,
  onToggle,
  onSelectAll,
  onClear,
}: {
  endpoints: EndpointConfig[];
  selectedIds: string[];
  onToggle: (id: string, selected: boolean) => void;
  onSelectAll: () => void;
  onClear: () => void;
}) {
  return (
    <FieldSet>
      <FieldLegend>Endpoints to generate</FieldLegend>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="xs" onClick={onSelectAll}>
          Select all
        </Button>
        <Button type="button" variant="ghost" size="xs" onClick={onClear}>
          Clear
        </Button>
      </div>
      <ScrollArea className="h-48 pr-3">
        <div className="flex flex-col gap-2">
          {endpoints.map((endpoint) => (
            <Field key={endpoint.id} orientation="horizontal" className="rounded-lg border p-3">
              <Switch
                id={`bulk-endpoint-${endpoint.id}`}
                checked={selectedIds.includes(endpoint.id)}
                onCheckedChange={(selected) => onToggle(endpoint.id, selected)}
              />
              <FieldContent>
                <FieldLabel htmlFor={`bulk-endpoint-${endpoint.id}`}>
                  {endpoint.name}
                </FieldLabel>
                <FieldDescription>{endpoint.method} {endpoint.url}</FieldDescription>
              </FieldContent>
            </Field>
          ))}
        </div>
      </ScrollArea>
    </FieldSet>
  );
}
